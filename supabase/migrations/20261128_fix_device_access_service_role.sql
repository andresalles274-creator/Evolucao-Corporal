-- RLS bypass does not grant SQL table privileges. The Edge Function must read
-- these three tables before it can authorize a coach or issue a student session.
grant select on table public.coach_users, public.profiles, public.student_access_controls to service_role;
