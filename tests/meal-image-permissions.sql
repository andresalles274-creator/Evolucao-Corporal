-- Exercise real RLS with existing accounts; all test records are rolled back.
begin;
create temporary table meal_image_test as
select m.id meal_id,p.user_id student_id,
 (select user_id from public.coach_users limit 1) coach_id,
 (select pr.user_id from public.profiles pr where pr.is_active and pr.user_id<>p.user_id
  and not exists(select 1 from public.coach_users c where c.user_id=pr.user_id) limit 1) other_id
from public.diet_plan_meals m join public.diet_plans p on p.id=m.plan_id
join public.profiles pr on pr.user_id=p.user_id
where p.is_active and pr.is_active
and not exists(select 1 from public.student_access_controls c where c.user_id=p.user_id and c.is_suspended)
and not exists(select 1 from public.coach_users c where c.user_id=p.user_id)
limit 1;
grant select on meal_image_test to authenticated;
do $$begin
 if not exists(select 1 from meal_image_test where coach_id is not null and other_id is not null) then
  raise exception 'Missing test accounts';
 end if;
end$$;
select set_config('request.jwt.claims',json_build_object('sub',coach_id,'role','authenticated')::text,true) from meal_image_test;
set local role authenticated;
insert into public.diet_meal_images(meal_id,block_index,object_path)
select meal_id,64,coach_id||'/'||meal_id||'/11111111-1111-1111-1111-111111111111.jpg' from meal_image_test;
do $$begin
 if (select count(*) from public.diet_meal_images where block_index=64)<>1 then raise exception 'Coach write failed';end if;
end$$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',student_id,'role','authenticated')::text,true) from meal_image_test;
set local role authenticated;
do $$
declare affected integer;
begin
 if (select count(*) from public.diet_meal_images where block_index=64)<>1 then raise exception 'Own student cannot read';end if;
 begin
  insert into public.diet_meal_images(meal_id,block_index,object_path)
  select meal_id,63,student_id||'/'||meal_id||'/11111111-1111-1111-1111-111111111111.jpg' from meal_image_test;
  raise exception 'Student insert was allowed';
 exception when insufficient_privilege then null;
 end;
 update public.diet_meal_images set updated_at=now() where block_index=64;
 get diagnostics affected=row_count;
 if affected<>0 then raise exception 'Student update was allowed';end if;
 delete from public.diet_meal_images where block_index=64;
 get diagnostics affected=row_count;
 if affected<>0 then raise exception 'Student delete was allowed';end if;
end$$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',other_id,'role','authenticated')::text,true) from meal_image_test;
set local role authenticated;
do $$begin
 if exists(select 1 from public.diet_meal_images where block_index=64) then raise exception 'Other student can read';end if;
end$$;
reset role;
set local role anon;
do $$begin
 begin
  perform 1 from public.diet_meal_images;
  raise exception 'Anonymous access was allowed';
 exception when insufficient_privilege then null;
 end;
end$$;
reset role;
rollback;
select 'PASS: coach write; own student read; student insert/update/delete denied; other student and anonymous read denied; test rolled back' result;
