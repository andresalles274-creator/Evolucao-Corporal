create schema if not exists ec_notice_private;
revoke all on schema ec_notice_private from public, anon, authenticated;
grant usage on schema ec_notice_private to authenticated;

create table ec_notice_private.notices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('coach','billing')),
 title text not null,
 body text not null,
 created_at timestamptz not null default now(),
 read_at timestamptz,
 batch_id uuid,
 sender_id uuid references auth.users(id) on delete set null,
 dedupe_key text,
 unique(user_id,dedupe_key)
);
alter table ec_notice_private.notices enable row level security;
revoke all on ec_notice_private.notices from public, anon, authenticated;
create index notices_user_created on ec_notice_private.notices(user_id,created_at desc);
create index notices_batch on ec_notice_private.notices(batch_id) where kind='coach';

create function ec_notice_private.billing_notice(p_uid uuid,p_today date)
returns table(dedupe_key text,title text,body text)
language plpgsql stable security invoker set search_path='' as $$
declare
  start_date date; plan text; months integer; off_month integer;
  current_due date; next_due date; due date; stage text; plan_label text;
  automatic boolean := false; automatic_start date;
begin
 select b.plan_start_date,b.plan_type into start_date,plan
 from public.student_billing_settings b
 where b.user_id=p_uid and b.reminders_enabled is true;
 if start_date is null or plan not in ('mensal','trimestral','semestral') then return; end if;
 months:=case plan when 'trimestral' then 3 when 'semestral' then 6 else 1 end;
 plan_label:=case plan when 'trimestral' then 'trimestral' when 'semestral' then 'semestral' else 'mensal' end;
 if plan='mensal' then
   select s.first_cycle into automatic_start from public.mp_live_subscriptions s
    where s.user_id=p_uid and s.status in ('creating','pending','authorized','paused')
    order by s.created_at desc limit 1;
 end if;
 if automatic_start is not null then
   start_date:=automatic_start; automatic:=true;
 end if;
 if start_date>p_today then next_due:=start_date;
 else
   off_month:=((extract(year from p_today)::int-extract(year from start_date)::int)*12+extract(month from p_today)::int-extract(month from start_date)::int)/months*months;
   current_due:=(start_date+pg_catalog.make_interval(months=>off_month))::date;
   if current_due>p_today then off_month:=off_month-months; end if;
   current_due:=(start_date+pg_catalog.make_interval(months=>off_month))::date;
   next_due:=(start_date+pg_catalog.make_interval(months=>off_month+months))::date;
 end if;
 if current_due=p_today then due:=current_due;stage:='today';
 elsif next_due-p_today between 1 and 3 then due:=next_due;stage:='before';
 elsif p_today-current_due between 3 and 7 then due:=current_due;stage:='pending';
 else return; end if;
 if exists(select 1 from public.student_payments p where p.user_id=p_uid and p.due_date=due and p.status in ('paid','waived'))
 or exists(select 1 from public.mp_live_invoices i join public.mp_live_subscriptions s on s.id=i.subscription_id where s.user_id=p_uid and i.cycle_due=due and i.status='paid') then return; end if;
 dedupe_key:='billing:'||due::text||':'||stage;
 title:=case stage when 'today' then 'Seu plano vence hoje' when 'before' then 'Vencimento do plano se aproximando' else 'Acompanhe o pagamento do seu plano' end;
 body:='Plano '||plan_label||' — vencimento: '||pg_catalog.to_char(due,'DD/MM/YYYY')||'. '||
 case when automatic then
   case when stage='pending' then 'O pagamento automático ainda não consta como confirmado. Confira a situação no aplicativo ou fale com o Coach antes de realizar outro pagamento.'
   else 'A cobrança automática é gerenciada pelo Mercado Pago. Confira a situação no aplicativo.' end
 else case when stage='pending' then 'O pagamento ainda não consta como confirmado. Se já pagou, desconsidere e confirme com o Coach.'
 else 'Se precisar combinar o pagamento, fale com o Coach.' end end;
 return next;
end $$;

create function ec_notice_private.list_notices() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); bill record; current_key text;
begin
 if uid is null or not exists(select 1 from public.profiles p where p.user_id=uid and p.is_active is true)
 or exists(select 1 from public.coach_users c where c.user_id=uid)
 or exists(select 1 from public.student_access_controls a where a.user_id=uid and a.is_suspended is true) then return '[]'::jsonb; end if;
 select * into bill from ec_notice_private.billing_notice(uid,(now() at time zone 'America/Sao_Paulo')::date);
 current_key:=bill.dedupe_key;
 if current_key is not null then
 insert into ec_notice_private.notices(user_id,kind,title,body,dedupe_key)
 values(uid,'billing',bill.title,bill.body,current_key)
 on conflict(user_id,dedupe_key) do nothing;
 end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from
 (select n.id,n.kind,n.title,n.body,n.created_at,n.read_at
 from ec_notice_private.notices n where n.user_id=uid and
 (n.kind='coach' or n.dedupe_key=current_key or n.read_at is not null)
 order by (n.read_at is null) desc,n.created_at desc limit 100) x),'[]'::jsonb);
end $$;

create function ec_notice_private.read_notice(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update ec_notice_private.notices set read_at=coalesce(read_at,now()) where id=p_id and user_id=auth.uid();
 return found;
end $$;

create function ec_notice_private.send_notice(p_target uuid,p_title text,p_body text,p_batch uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); total integer;
begin
 if uid is null or not exists(select 1 from public.coach_users c where c.user_id=uid) then raise exception 'Acesso restrito ao coach' using errcode='42501'; end if;
 if p_batch is null or coalesce(length(btrim(p_title)),0) not between 1 and 100 or coalesce(length(btrim(p_body)),0) not between 1 and 2000 then raise exception 'Título ou mensagem inválidos'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_batch::text,0));
 select count(*) into total from ec_notice_private.notices where batch_id=p_batch and sender_id=uid;
 if total>0 then return total; end if;
 insert into ec_notice_private.notices(user_id,kind,title,body,batch_id,sender_id)
 select p.user_id,'coach',btrim(p_title),btrim(p_body),p_batch,uid
 from public.profiles p where p.is_active is true and (p_target is null or p.user_id=p_target)
 and not exists(select 1 from public.coach_users c where c.user_id=p.user_id)
 and not exists(select 1 from public.student_access_controls a where a.user_id=p.user_id and a.is_suspended is true);
 get diagnostics total=row_count;
 return total;
end $$;

create function ec_notice_private.sent_history() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.coach_users c where c.user_id=auth.uid()) then raise exception 'Acesso restrito ao coach' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from
 (select n.batch_id,min(n.title) title,min(n.created_at) created_at,count(*) total,count(n.read_at) read_count
 from ec_notice_private.notices n where n.kind='coach' and n.sender_id=auth.uid()
 group by n.batch_id order by min(n.created_at) desc limit 30) x),'[]'::jsonb);
end $$;

revoke all on all functions in schema ec_notice_private from public, anon, authenticated;
grant execute on function ec_notice_private.list_notices(),ec_notice_private.read_notice(uuid),ec_notice_private.send_notice(uuid,text,text,uuid),ec_notice_private.sent_history() to authenticated;
create function public.ec_list_notices() returns jsonb language sql security invoker set search_path='' as $$ select ec_notice_private.list_notices() $$;
create function public.ec_read_notice(p_id uuid) returns boolean language sql security invoker set search_path='' as $$ select ec_notice_private.read_notice(p_id) $$;
create function public.ec_send_notice(p_target uuid,p_title text,p_body text,p_batch uuid) returns integer language sql security invoker set search_path='' as $$ select ec_notice_private.send_notice(p_target,p_title,p_body,p_batch) $$;
create function public.ec_sent_history() returns jsonb language sql security invoker set search_path='' as $$ select ec_notice_private.sent_history() $$;
revoke all on function public.ec_list_notices(),public.ec_read_notice(uuid),public.ec_send_notice(uuid,text,text,uuid),public.ec_sent_history() from public,anon,authenticated;
grant execute on function public.ec_list_notices(),public.ec_read_notice(uuid),public.ec_send_notice(uuid,text,text,uuid),public.ec_sent_history() to authenticated;
