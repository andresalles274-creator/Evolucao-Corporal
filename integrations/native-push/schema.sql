-- Apply after integrations/push/schema.sql; test in staging before production.
-- Push registrations and delivery receipts live outside exposed schemas.
create table ec_notice_private.native_subscriptions(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 token text not null unique,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table ec_notice_private.native_subscriptions enable row level security;
create index native_subscriptions_user on ec_notice_private.native_subscriptions(user_id);
create table ec_notice_private.native_delivery(
 notice_id uuid not null references ec_notice_private.notices(id) on delete cascade,
 subscription_id uuid not null references ec_notice_private.native_subscriptions(id) on delete cascade,
 attempts int not null default 0, lease_until timestamptz, next_try timestamptz not null default now(),
 sent_at timestamptz, failed boolean not null default false,
 primary key(notice_id,subscription_id)
);
alter table ec_notice_private.native_delivery enable row level security;
create function ec_notice_private.native_register(p_token text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles where user_id=uid and is_active is true)
 or exists(select 1 from public.coach_users where user_id=uid)
 or exists(select 1 from public.student_access_controls where user_id=uid and is_suspended is true) then raise exception 'Acesso indisponível' using errcode='42501'; end if;
 if p_token is null or length(p_token) not between 20 and 4096 or p_token !~ '^[A-Za-z0-9_:-]+$' then raise exception 'Token inválido'; end if;
 if (select count(*) from ec_notice_private.native_subscriptions where user_id=uid and token<>p_token)>=10 then raise exception 'Limite de dispositivos atingido'; end if;
 insert into ec_notice_private.native_subscriptions(user_id,token) values(uid,p_token)
 on conflict(token) do update set user_id=uid,updated_at=now(),
 created_at=case when native_subscriptions.user_id=uid then native_subscriptions.created_at else now() end;
 return true;
end $$;
create function ec_notice_private.native_unregister(p_token text) returns boolean language sql security definer set search_path='' as $$
 with d as(delete from ec_notice_private.native_subscriptions where user_id=auth.uid() and token=p_token returning 1) select exists(select 1 from d)
$$;
create function ec_notice_private.native_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'America/Sao_Paulo')::date; result jsonb;
begin
 delete from ec_notice_private.native_subscriptions where updated_at<now()-interval '120 days';
 -- Billing notices are generated on the server even when the app is closed.
 insert into ec_notice_private.notices(user_id,kind,title,body,dedupe_key)
 select distinct s.user_id,'billing',b.title,b.body,b.dedupe_key
 from ec_notice_private.native_subscriptions s
 join public.profiles p on p.user_id=s.user_id and p.is_active is true
 cross join lateral ec_notice_private.billing_notice(s.user_id,d) b
 where not exists(select 1 from public.coach_users c where c.user_id=s.user_id)
 and not exists(select 1 from public.student_access_controls a where a.user_id=s.user_id and a.is_suspended is true)
 on conflict(user_id,dedupe_key) do nothing;
 insert into ec_notice_private.native_delivery(notice_id,subscription_id)
 select n.id,s.id from ec_notice_private.notices n join ec_notice_private.native_subscriptions s on s.user_id=n.user_id
 join public.profiles p on p.user_id=n.user_id and p.is_active is true
 where n.read_at is null and n.created_at>=s.created_at and n.created_at>=now()-interval '7 days'
 and not exists(select 1 from public.student_access_controls a where a.user_id=n.user_id and a.is_suspended is true)
 and (n.kind='coach' or exists(select 1 from ec_notice_private.billing_notice(n.user_id,d) b where b.dedupe_key=n.dedupe_key))
 on conflict do nothing;
 with candidates as(
 select q.notice_id,q.subscription_id from ec_notice_private.native_delivery q
 join ec_notice_private.notices n on n.id=q.notice_id
 join ec_notice_private.native_subscriptions s on s.id=q.subscription_id and s.user_id=n.user_id
 join public.profiles p on p.user_id=n.user_id and p.is_active is true
 where q.sent_at is null and not q.failed and q.attempts<5 and q.next_try<=now() and (q.lease_until is null or q.lease_until<now())
 and n.read_at is null and n.created_at>=s.created_at and n.created_at>=now()-interval '7 days'
 and not exists(select 1 from public.student_access_controls a where a.user_id=n.user_id and a.is_suspended is true)
 and (n.kind='coach' or exists(select 1 from ec_notice_private.billing_notice(n.user_id,d) b where b.dedupe_key=n.dedupe_key))
 order by n.created_at for update of q skip locked limit 50
 ), claimed as (
 update ec_notice_private.native_delivery q set attempts=q.attempts+1,lease_until=now()+interval '4 minutes'
 from candidates c where q.notice_id=c.notice_id and q.subscription_id=c.subscription_id returning q.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('notice_id',q.notice_id,'subscription_id',q.subscription_id,'attempts',q.attempts,
 'token',s.token,'user_id',n.user_id,'kind',n.kind,'title',case when n.kind='billing' or n.push_preview then n.title else 'Nova mensagem do Coach' end,'preview',case when n.kind='coach' and n.push_preview then left(n.body,180) else null end)),'[]'::jsonb) into result
 from claimed q join ec_notice_private.notices n on n.id=q.notice_id join ec_notice_private.native_subscriptions s on s.id=q.subscription_id;
 return result;
end $$;
create function ec_notice_private.native_result(p_notice uuid,p_subscription uuid,p_attempt int,p_status text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status='gone' then
 delete from ec_notice_private.native_subscriptions where id=p_subscription and exists(select 1 from ec_notice_private.native_delivery where notice_id=p_notice and subscription_id=p_subscription and attempts=p_attempt);
 else
 update ec_notice_private.native_delivery set sent_at=case when p_status='sent' then now() else null end,
 failed=(p_status='permanent' or (p_status<>'sent' and p_attempt>=5)),lease_until=null,next_try=now()+make_interval(mins=>least(30,p_attempt*2))
 where notice_id=p_notice and subscription_id=p_subscription and attempts=p_attempt and sent_at is null;
 end if;
end $$;

revoke all on ec_notice_private.native_subscriptions,ec_notice_private.native_delivery from public,anon,authenticated;
revoke all on function ec_notice_private.native_register(text),ec_notice_private.native_unregister(text),ec_notice_private.native_claim(),ec_notice_private.native_result(uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function ec_notice_private.native_register(text),ec_notice_private.native_unregister(text) to authenticated;
grant execute on function ec_notice_private.native_claim(),ec_notice_private.native_result(uuid,uuid,int,text) to service_role;
create function public.ec_native_register(p_token text) returns boolean language sql security invoker set search_path='' as $$ select ec_notice_private.native_register(p_token) $$;
create function public.ec_native_unregister(p_token text) returns boolean language sql security invoker set search_path='' as $$ select ec_notice_private.native_unregister(p_token) $$;
create function public.ec_native_claim() returns jsonb language sql security invoker set search_path='' as $$ select ec_notice_private.native_claim() $$;
create function public.ec_native_result(p_notice uuid,p_subscription uuid,p_attempt int,p_status text) returns void language sql security invoker set search_path='' as $$ select ec_notice_private.native_result(p_notice,p_subscription,p_attempt,p_status) $$;
revoke all on function public.ec_native_register(text),public.ec_native_unregister(text),public.ec_native_claim(),public.ec_native_result(uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function public.ec_native_register(text),public.ec_native_unregister(text) to authenticated;
grant execute on function public.ec_native_claim(),public.ec_native_result(uuid,uuid,int,text) to service_role;
