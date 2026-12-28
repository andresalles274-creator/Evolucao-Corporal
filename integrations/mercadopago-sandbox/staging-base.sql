-- Exclusivo para um projeto novo de homologação; não aplicar em produção.
begin;
create table public.profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null,
 is_active boolean not null default false
);
create table public.coach_users (
 user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.student_billing_settings (
 user_id uuid primary key references public.profiles(user_id) on delete cascade,
 billing_day integer not null check(billing_day between 1 and 28),
 monthly_amount numeric(10,2) not null default 129.90 check(monthly_amount>0),
 plan_type text not null check(plan_type='mensal')
);
alter table public.profiles enable row level security;
alter table public.coach_users enable row level security;
alter table public.student_billing_settings enable row level security;
revoke all on public.profiles,public.coach_users,public.student_billing_settings from anon,authenticated,public;
grant select,insert,update on public.profiles,public.coach_users,public.student_billing_settings to service_role;
commit;
