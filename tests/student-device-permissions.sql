-- Run after the migrations using a connection allowed to SET ROLE.
-- This catches missing SQL grants that JavaScript auth mocks cannot reproduce.
begin;
set local role service_role;
do $$
begin
 perform user_id from public.coach_users limit 1;
 perform user_id,is_active from public.profiles limit 1;
 perform user_id,is_suspended from public.student_access_controls limit 1;
 perform id from public.student_device_requests limit 1;
 if not has_function_privilege(current_user,'public.approve_student_device(uuid,uuid,uuid)','EXECUTE') then
  raise exception 'The access server cannot execute device approvals';
 end if;
end $$;
reset role;
do $$
begin
 if has_table_privilege('authenticated','public.student_device_requests','SELECT')
 or has_function_privilege('authenticated','public.approve_student_device(uuid,uuid,uuid)','EXECUTE') then
  raise exception 'Student clients must not read device secrets or approve devices';
 end if;
end $$;
rollback;
