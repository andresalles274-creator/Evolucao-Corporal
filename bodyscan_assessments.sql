-- Isolated history: do not alter existing manual measurements.
create table public.bodyscan_assessments (
  id uuid primary key,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  measured_at timestamptz not null,
  created_at timestamptz not null default now(),
  profile jsonb not null check (jsonb_typeof(profile)='object' and octet_length(profile::text)<1024),
  metrics jsonb not null check (jsonb_typeof(metrics)='object' and octet_length(metrics::text)<16000),
  algorithm_wire integer not null check (algorithm_wire=37),
  validation text not null default 'experimental' check (validation='experimental')
);
create index bodyscan_assessments_student_date_idx on public.bodyscan_assessments(user_id,measured_at desc);
alter table public.bodyscan_assessments enable row level security;
revoke all on public.bodyscan_assessments from public,anon,authenticated;
grant select,insert on public.bodyscan_assessments to authenticated;
create policy body_scan_read on public.bodyscan_assessments for select to authenticated
  using ((select public.is_coach()) or (user_id=(select auth.uid()) and (select public.student_has_access())));
create policy body_scan_coach_insert on public.bodyscan_assessments for insert to authenticated
  with check ((select public.is_coach()) and created_by=(select auth.uid())
    and exists (select 1 from public.profiles p where p.user_id=bodyscan_assessments.user_id and p.is_active));
