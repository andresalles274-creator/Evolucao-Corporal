-- No alteration of existing Pix/manual payment data or access controls.
create table public.mp_live_control (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 seller_id text not null check(seller_id ~ '^[0-9]+$'),
 scheduler_hash text not null check(scheduler_hash ~ '^[a-f0-9]{64}$'),
 last_run timestamptz
);
create table public.mp_live_offers (
 user_id uuid primary key references public.profiles(user_id) on delete restrict,
 amount numeric(10,2) not null check(amount between 1 and 10000),
 billing_day integer not null check(billing_day between 1 and 28),
 plan_start date not null,
 enabled boolean not null default true,
 approved_by uuid not null references auth.users(id),
 version uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
create table public.mp_live_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(user_id) on delete restrict,
 amount numeric(10,2) not null check(amount between 1 and 10000),
 billing_day integer not null check(billing_day between 1 and 28),
 first_cycle date not null,
 offer_version uuid not null,
 consent_at timestamptz not null default now(),
 provider_id text unique,
 payer_id text,
 checkout_url text,
 status text not null default 'creating' check(status in ('creating','pending','authorized','paused','cancelled')),
 provider_updated_at timestamptz not null default 'epoch',
 last_sync timestamptz,
 created_at timestamptz not null default now(),
 unique(user_id,first_cycle)
);
create unique index mp_live_unique_active on public.mp_live_subscriptions(user_id) where status<>'cancelled';
create table public.mp_live_invoices (
 provider_invoice_id text primary key,
 subscription_id uuid not null references public.mp_live_subscriptions(id) on delete restrict,
 provider_payment_id text unique,
 cycle_due date not null,
 debit_date date not null,
 amount numeric(10,2) not null,
 provider_status text not null,
 status text not null check(status in ('paid','pending')),
 provider_updated_at timestamptz not null
);
create index mp_live_invoice_subscription on public.mp_live_invoices(subscription_id,cycle_due);
alter table public.mp_live_control enable row level security;
alter table public.mp_live_offers enable row level security;
alter table public.mp_live_subscriptions enable row level security;
alter table public.mp_live_invoices enable row level security;
revoke all on public.mp_live_control,public.mp_live_offers,public.mp_live_subscriptions,public.mp_live_invoices from public,anon,authenticated;
grant select,insert,update on public.mp_live_control,public.mp_live_offers,public.mp_live_subscriptions,public.mp_live_invoices to service_role;
-- Only a trusted backend may save an offer. Lock the billing row for offer/reserve serialization.
create function public.mp_live_set_offer(uid uuid,actor uuid,price numeric,allow boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare b public.student_billing_settings%rowtype;
begin
 if not exists(select 1 from public.coach_users where user_id=actor) then return false; end if;
 select * into b from public.student_billing_settings where user_id=uid for update;
 if not found or b.plan_type<>'mensal' or b.plan_start_date is null or b.billing_day<>extract(day from b.plan_start_date) or b.billing_day not between 1 and 28 then return false; end if;
 if exists(select 1 from public.mp_live_subscriptions where user_id=uid and status<>'cancelled') then return false; end if;
 if not allow then update public.mp_live_offers set enabled=false,version=gen_random_uuid(),updated_at=now() where user_id=uid;return true;end if;
 if price is null or price<1 or price>10000 or price<>round(price,2) then return false;end if;
 if not exists(select 1 from public.profiles where user_id=uid and is_active=true) then return false;end if;
 insert into public.mp_live_offers(user_id,amount,billing_day,plan_start,approved_by)
 values(uid,price,b.billing_day,b.plan_start_date,actor)
 on conflict(user_id) do update set amount=excluded.amount,billing_day=excluded.billing_day,plan_start=excluded.plan_start,approved_by=actor,enabled=true,version=gen_random_uuid(),updated_at=now();
 return true;
end $$;
create function public.mp_live_reserve(uid uuid,expected_version uuid,expected_amount numeric)
returns uuid language plpgsql security invoker set search_path='' as $$
declare b public.student_billing_settings%rowtype; o public.mp_live_offers%rowtype; d date:=(now() at time zone 'America/Sao_Paulo')::date; ref uuid;
begin
 if expected_amount is null or expected_version is null or not exists(select 1 from public.mp_live_control where id and enabled) then return null;end if;
 select * into b from public.student_billing_settings where user_id=uid for update;
 if not found or b.plan_type<>'mensal' or b.plan_start_date is null or d<b.plan_start_date or b.billing_day<>extract(day from b.plan_start_date) or b.billing_day<>extract(day from d) then return null;end if;
 select * into o from public.mp_live_offers where user_id=uid for update;
 if not found or not o.enabled or o.version<>expected_version or o.amount<>expected_amount or o.billing_day<>b.billing_day or o.plan_start<>b.plan_start_date then return null; end if;
 if not exists(select 1 from public.profiles where user_id=uid and is_active=true) or exists(select 1 from public.student_access_controls where user_id=uid and is_suspended=true) then return null;end if;
 if exists(select 1 from public.student_payments where user_id=uid and due_date=d and status in ('paid','waived')) or exists(select 1 from public.mp_live_subscriptions where user_id=uid and (status<>'cancelled' or first_cycle=d)) then return null;end if;
 insert into public.mp_live_subscriptions(user_id,amount,billing_day,first_cycle,offer_version) values(uid,o.amount,o.billing_day,d,o.version) returning id into ref;
 return ref;
end $$;
-- prevent concurrent/stale manual toggles from writing a cycle already reserved for automatic payment.
-- Existing records, waived status, and all students not using automatic payment are preserved.
create schema if not exists mp_live_private;
revoke all on schema mp_live_private from public,anon,authenticated;
create function mp_live_private.guard_manual() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.student_billing_settings where user_id=new.user_id for update;
 if exists(select 1 from public.mp_live_subscriptions s where s.user_id=new.user_id and s.first_cycle<=new.due_date and s.status<>'cancelled')
 or exists(select 1 from public.mp_live_invoices i join public.mp_live_subscriptions s on s.id=i.subscription_id where s.user_id=new.user_id and i.cycle_due=new.due_date and i.status='paid')
 then raise exception 'Mensalidade recorrente: consulte a assinatura antes de registrar Pix ou pagamento manual';end if;
 return new;
end $$;
revoke execute on function mp_live_private.guard_manual() from public,anon,authenticated;
create trigger mp_live_guard_manual before insert or update on public.student_payments for each row execute function mp_live_private.guard_manual();
create function public.mp_live_record_invoice(p jsonb) returns void language sql security invoker set search_path='' as $$
 insert into public.mp_live_invoices(provider_invoice_id,subscription_id,provider_payment_id,cycle_due,debit_date,amount,provider_status,status,provider_updated_at)
 values(p->>'provider_invoice_id',(p->>'subscription_id')::uuid,p->>'provider_payment_id',(p->>'cycle_due')::date,(p->>'debit_date')::date,(p->>'amount')::numeric,p->>'provider_status',p->>'status',(p->>'provider_updated_at')::timestamptz)
 on conflict(provider_invoice_id) do update set provider_payment_id=excluded.provider_payment_id,provider_status=excluded.provider_status,status=excluded.status,provider_updated_at=excluded.provider_updated_at
 where mp_live_invoices.subscription_id=excluded.subscription_id and mp_live_invoices.amount=excluded.amount and mp_live_invoices.cycle_due=excluded.cycle_due and (mp_live_invoices.provider_updated_at<excluded.provider_updated_at or (mp_live_invoices.provider_updated_at=excluded.provider_updated_at and mp_live_invoices.status='paid' and excluded.status='pending'));
$$;
revoke execute on function public.mp_live_set_offer(uuid,uuid,numeric,boolean),public.mp_live_reserve(uuid,uuid,numeric),public.mp_live_record_invoice(jsonb) from public,anon,authenticated;
grant execute on function public.mp_live_set_offer(uuid,uuid,numeric,boolean),public.mp_live_reserve(uuid,uuid,numeric),public.mp_live_record_invoice(jsonb) to service_role;
create function mp_live_private.guard_plan() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.plan_type,new.plan_start_date,new.billing_day,new.monthly_amount) is distinct from (old.plan_type,old.plan_start_date,old.billing_day,old.monthly_amount)
 and exists(select 1 from public.mp_live_subscriptions where user_id=old.user_id and status<>'cancelled')
 then raise exception 'Cancele a assinatura recorrente antes de alterar as condições do plano';end if;
 return new;
end $$;
revoke execute on function mp_live_private.guard_plan() from public,anon,authenticated;
create trigger mp_live_guard_plan before update on public.student_billing_settings for each row execute function mp_live_private.guard_plan();
