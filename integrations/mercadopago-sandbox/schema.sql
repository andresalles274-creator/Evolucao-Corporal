-- Aplicar SOMENTE em projeto Supabase de homologação separado. Não é migração de produção.
begin;
create table public.mp_sandbox_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(user_id) on delete restrict,
 amount numeric(10,2) not null check(amount=129.90),
 billing_day integer not null check(billing_day between 1 and 28),
 provider_id text unique,
 checkout_url text,
 status text not null default 'creating' check(status in ('creating','pending','authorized','paused','cancelled')),
 created_at timestamptz not null default now(),
 provider_updated_at timestamptz not null default 'epoch'
);
create unique index mp_sandbox_one_current on public.mp_sandbox_subscriptions(user_id) where status <> 'cancelled';
create table public.mp_sandbox_invoices (
 provider_invoice_id text primary key,
 subscription_id uuid not null references public.mp_sandbox_subscriptions(id) on delete restrict,
 provider_payment_id text unique,
 due_date date not null,
 amount numeric(10,2) not null check(amount=129.90),
 provider_status text not null,
 status text not null check(status in ('paid','pending')),
 provider_updated_at timestamptz not null
);
alter table public.mp_sandbox_subscriptions enable row level security;
alter table public.mp_sandbox_invoices enable row level security;
revoke all on public.mp_sandbox_subscriptions,public.mp_sandbox_invoices from anon,authenticated,public;
grant select,insert,update on public.mp_sandbox_subscriptions,public.mp_sandbox_invoices to service_role;
-- Só o backend autorizado pode gravar. Não altera student_payments, student_billing_settings nem acesso.
create function public.mp_sandbox_record_invoice(p jsonb) returns void language sql security invoker set search_path='' as $$
 insert into public.mp_sandbox_invoices(provider_invoice_id,subscription_id,provider_payment_id,due_date,amount,provider_status,status,provider_updated_at)
 values(p->>'provider_invoice_id',(p->>'subscription_id')::uuid,p->>'provider_payment_id',(p->>'due_date')::date,(p->>'amount')::numeric,p->>'provider_status',p->>'status',(p->>'provider_updated_at')::timestamptz)
 on conflict(provider_invoice_id) do update set provider_payment_id=excluded.provider_payment_id,
 due_date=excluded.due_date,provider_status=excluded.provider_status,status=excluded.status,provider_updated_at=excluded.provider_updated_at
 where mp_sandbox_invoices.subscription_id=excluded.subscription_id and (
   mp_sandbox_invoices.provider_updated_at<excluded.provider_updated_at or
   (mp_sandbox_invoices.provider_updated_at=excluded.provider_updated_at and mp_sandbox_invoices.status='paid' and excluded.status='pending')
 );
$$;
revoke execute on function public.mp_sandbox_record_invoice(jsonb) from public,anon,authenticated;
grant execute on function public.mp_sandbox_record_invoice(jsonb) to service_role;
commit;
