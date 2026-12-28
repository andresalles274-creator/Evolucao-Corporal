-- Push registrations and delivery receipts live outside exposed schemas.
create table ec_notice_private.push_subscriptions(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique,
 p256dh text not null, auth_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table ec_notice_private.push_subscriptions enable row level security;
create index push_subscriptions_user on ec_notice_private.push_subscriptions(user_id);
create table ec_notice_private.push_delivery(
 notice_id uuid not null references ec_notice_private.notices(id) on delete cascade,
 subscription_id uuid not null references ec_notice_private.push_subscriptions(id) on delete cascade,
 attempts int not null default 0, lease_until timestamptz, next_try timestamptz not null default now(),
 sent_at timestamptz, failed boolean not null default false,
 primary key(notice_id,subscription_id)
);
alter table ec_notice_private.push_delivery enable row level security;
create table ec_notice_private.push_config(
 singleton boolean primary key default true check(singleton),
 public_key text, private_key_id uuid, job_token_id uuid not null
);
alter table ec_notice_private.push_config enable row level security;
revoke all on ec_notice_private.push_subscriptions,ec_notice_private.push_delivery,ec_notice_private.push_config from public,anon,authenticated;
insert into ec_notice_private.push_config(singleton,job_token_id) values(true,vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'ec-push-job-token'));

create function ec_notice_private.push_public_key() returns text language sql stable security definer set search_path='' as $$
 select public_key from ec_notice_private.push_config where auth.uid() is not null
$$;
create function ec_notice_private.push_register(p_endpoint text,p_p256dh text,p_auth text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles where user_id=uid and is_active is true)
 or exists(select 1 from public.coach_users where user_id=uid)
 or exists(select 1 from public.student_access_controls where user_id=uid and is_suspended is true) then raise exception 'Acesso indisponível' using errcode='42501'; end if;
 if p_endpoint is null or length(p_endpoint)>2048 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^[:space:]]+$'
 or coalesce(p_p256dh,'') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_auth,'') !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'Inscrição push inválida'; end if;
 if (select count(*) from ec_notice_private.push_subscriptions where user_id=uid and endpoint<>p_endpoint)>=10 then raise exception 'Limite de dispositivos atingido'; end if;
 insert into ec_notice_private.push_subscriptions(user_id,endpoint,p256dh,auth_key) values(uid,p_endpoint,p_p256dh,p_auth)
 on conflict(endpoint) do update set user_id=uid,p256dh=excluded.p256dh,auth_key=excluded.auth_key,updated_at=now(),
 created_at=case when push_subscriptions.user_id=uid then push_subscriptions.created_at else now() end;
 return true;
end $$;
create function ec_notice_private.push_unregister(p_endpoint text) returns boolean language sql security definer set search_path='' as $$
 with d as(delete from ec_notice_private.push_subscriptions where user_id=auth.uid() and endpoint=p_endpoint returning 1) select exists(select 1 from d)
$$;
create function ec_notice_private.push_job_auth(p_token text) returns boolean language sql security definer set search_path='' as $$
 select coalesce(exists(select 1 from ec_notice_private.push_config c join vault.decrypted_secrets v on v.id=c.job_token_id where v.decrypted_secret=p_token),false)
$$;
create function ec_notice_private.push_keys(p_public text default null,p_private text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c ec_notice_private.push_config%rowtype; k text;
begin
 select * into c from ec_notice_private.push_config where singleton for update;
 if c.public_key is null and p_public ~ '^[A-Za-z0-9_-]{87}$' and p_private ~ '^[A-Za-z0-9_-]{43}$' then
   c.private_key_id:=vault.create_secret(p_private,'ec-push-vapid-private');
   c.public_key:=p_public;
   update ec_notice_private.push_config set public_key=c.public_key,private_key_id=c.private_key_id where singleton;
 end if;
 select decrypted_secret into k from vault.decrypted_secrets where id=c.private_key_id;
 return jsonb_build_object('publicKey',c.public_key,'privateKey',k);
end $$;

alter table ec_notice_private.notices add column push_preview boolean not null default false;
create function ec_notice_private.send_notice_preview(p_target uuid,p_title text,p_body text,p_batch uuid,p_preview boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare total integer;
begin
 total:=ec_notice_private.send_notice(p_target,p_title,p_body,p_batch);
 update ec_notice_private.notices set push_preview=coalesce(p_preview,false) where batch_id=p_batch and sender_id=auth.uid() and kind='coach';
 return total;
end $$;
revoke all on function ec_notice_private.send_notice_preview(uuid,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function ec_notice_private.send_notice_preview(uuid,text,text,uuid,boolean) to authenticated;
create function public.ec_send_notice_preview(p_target uuid,p_title text,p_body text,p_batch uuid,p_preview boolean) returns integer
language sql security invoker set search_path='' as $$ select ec_notice_private.send_notice_preview(p_target,p_title,p_body,p_batch,p_preview) $$;
revoke all on function public.ec_send_notice_preview(uuid,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.ec_send_notice_preview(uuid,text,text,uuid,boolean) to authenticated;

create function ec_notice_private.push_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'America/Sao_Paulo')::date; result jsonb;
begin
 -- Billing notices are generated on the server even when the app is closed.
 insert into ec_notice_private.notices(user_id,kind,title,body,dedupe_key)
 select distinct s.user_id,'billing',b.title,b.body,b.dedupe_key
 from ec_notice_private.push_subscriptions s
 join public.profiles p on p.user_id=s.user_id and p.is_active is true
 cross join lateral ec_notice_private.billing_notice(s.user_id,d) b
 where not exists(select 1 from public.coach_users c where c.user_id=s.user_id)
 and not exists(select 1 from public.student_access_controls a where a.user_id=s.user_id and a.is_suspended is true)
 on conflict(user_id,dedupe_key) do nothing;
 insert into ec_notice_private.push_delivery(notice_id,subscription_id)
 select n.id,s.id from ec_notice_private.notices n join ec_notice_private.push_subscriptions s on s.user_id=n.user_id
 join public.profiles p on p.user_id=n.user_id and p.is_active is true
 where n.read_at is null and n.created_at>=s.created_at and n.created_at>=now()-interval '7 days'
 and not exists(select 1 from public.student_access_controls a where a.user_id=n.user_id and a.is_suspended is true)
 and (n.kind='coach' or exists(select 1 from ec_notice_private.billing_notice(n.user_id,d) b where b.dedupe_key=n.dedupe_key))
 on conflict do nothing;
 with candidates as(
 select q.notice_id,q.subscription_id from ec_notice_private.push_delivery q
 join ec_notice_private.notices n on n.id=q.notice_id
 join ec_notice_private.push_subscriptions s on s.id=q.subscription_id and s.user_id=n.user_id
 join public.profiles p on p.user_id=n.user_id and p.is_active is true
 where q.sent_at is null and not q.failed and q.attempts<5 and q.next_try<=now() and (q.lease_until is null or q.lease_until<now())
 and n.read_at is null and n.created_at>=s.created_at and n.created_at>=now()-interval '7 days'
 and not exists(select 1 from public.student_access_controls a where a.user_id=n.user_id and a.is_suspended is true)
 and (n.kind='coach' or exists(select 1 from ec_notice_private.billing_notice(n.user_id,d) b where b.dedupe_key=n.dedupe_key))
 order by n.created_at for update of q skip locked limit 50
 ), claimed as (
 update ec_notice_private.push_delivery q set attempts=q.attempts+1,lease_until=now()+interval '4 minutes'
 from candidates c where q.notice_id=c.notice_id and q.subscription_id=c.subscription_id returning q.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('notice_id',q.notice_id,'subscription_id',q.subscription_id,'attempts',q.attempts,
 'endpoint',s.endpoint,'p256dh',s.p256dh,'auth',s.auth_key,'kind',n.kind,'title',case when n.kind='billing' or n.push_preview then n.title else 'Nova mensagem do Coach' end,'preview',case when n.kind='coach' and n.push_preview then left(n.body,180) else null end)),'[]'::jsonb) into result
 from claimed q join ec_notice_private.notices n on n.id=q.notice_id join ec_notice_private.push_subscriptions s on s.id=q.subscription_id;
 return result;
end $$;
create function ec_notice_private.push_result(p_notice uuid,p_subscription uuid,p_attempt int,p_status text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status='gone' then
 delete from ec_notice_private.push_subscriptions where id=p_subscription and exists(select 1 from ec_notice_private.push_delivery where notice_id=p_notice and subscription_id=p_subscription and attempts=p_attempt);
 else
 update ec_notice_private.push_delivery set sent_at=case when p_status='sent' then now() else null end,
 failed=(p_status='permanent' or (p_status<>'sent' and p_attempt>=5)),lease_until=null,next_try=now()+make_interval(mins=>least(30,p_attempt*2))
 where notice_id=p_notice and subscription_id=p_subscription and attempts=p_attempt and sent_at is null;
 end if;
end $$;
-- Private functions: grant the least privileges needed, then expose invoker wrappers.
revoke all on function ec_notice_private.push_public_key(),ec_notice_private.push_register(text,text,text),ec_notice_private.push_unregister(text),ec_notice_private.push_job_auth(text),ec_notice_private.push_keys(text,text),ec_notice_private.push_claim(),ec_notice_private.push_result(uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function ec_notice_private.push_public_key(),ec_notice_private.push_register(text,text,text),ec_notice_private.push_unregister(text) to authenticated;
grant usage on schema ec_notice_private to service_role;
grant execute on function ec_notice_private.push_job_auth(text),ec_notice_private.push_keys(text,text),ec_notice_private.push_claim(),ec_notice_private.push_result(uuid,uuid,int,text) to service_role;
create function public.ec_push_public_key() returns text language sql security invoker set search_path='' as $$ select ec_notice_private.push_public_key() $$;
create function public.ec_push_register(p_endpoint text,p_p256dh text,p_auth text) returns boolean language sql security invoker set search_path='' as $$ select ec_notice_private.push_register(p_endpoint,p_p256dh,p_auth) $$;
create function public.ec_push_unregister(p_endpoint text) returns boolean language sql security invoker set search_path='' as $$ select ec_notice_private.push_unregister(p_endpoint) $$;
create function public.ec_push_job_auth(p_token text) returns boolean language sql security invoker set search_path='' as $$ select ec_notice_private.push_job_auth(p_token) $$;
create function public.ec_push_keys(p_public text default null,p_private text default null) returns jsonb language sql security invoker set search_path='' as $$ select ec_notice_private.push_keys(p_public,p_private) $$;
create function public.ec_push_claim() returns jsonb language sql security invoker set search_path='' as $$ select ec_notice_private.push_claim() $$;
create function public.ec_push_result(p_notice uuid,p_subscription uuid,p_attempt int,p_status text) returns void language sql security invoker set search_path='' as $$ select ec_notice_private.push_result(p_notice,p_subscription,p_attempt,p_status) $$;
revoke all on function public.ec_push_public_key(),public.ec_push_register(text,text,text),public.ec_push_unregister(text),public.ec_push_job_auth(text),public.ec_push_keys(text,text),public.ec_push_claim(),public.ec_push_result(uuid,uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function public.ec_push_public_key(),public.ec_push_register(text,text,text),public.ec_push_unregister(text) to authenticated;
grant execute on function public.ec_push_job_auth(text),public.ec_push_keys(text,text),public.ec_push_claim(),public.ec_push_result(uuid,uuid,int,text) to service_role;
