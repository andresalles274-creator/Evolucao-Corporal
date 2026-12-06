-- Individual meal / shift illustrations. Students may read, only coaches may write.
create table public.diet_meal_images (
 meal_id uuid not null references public.diet_plan_meals(id) on delete cascade,
 block_index integer not null check (block_index between 0 and 64),
 object_path text not null check (object_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
 updated_at timestamptz not null default now(),
 primary key (meal_id,block_index)
);
alter table public.diet_meal_images enable row level security;
revoke all on public.diet_meal_images from anon;
grant select,insert,update,delete on public.diet_meal_images to authenticated;

create policy diet_meal_images_read on public.diet_meal_images
for select to authenticated using (
 (select public.is_coach()) or (
 (select public.student_has_access()) and exists (
  select 1 from public.diet_plan_meals m join public.diet_plans p on p.id=m.plan_id
  where m.id=meal_id and p.user_id=(select auth.uid())
 ))
);
create policy diet_meal_images_insert on public.diet_meal_images
for insert to authenticated with check (
 (select public.is_coach()) and split_part(object_path,'/',1)=(select auth.uid())::text
 and split_part(object_path,'/',2)=meal_id::text
);
create policy diet_meal_images_update on public.diet_meal_images
for update to authenticated using ((select public.is_coach())) with check (
 (select public.is_coach()) and split_part(object_path,'/',1)=(select auth.uid())::text
 and split_part(object_path,'/',2)=meal_id::text
);
create policy diet_meal_images_delete on public.diet_meal_images
for delete to authenticated using ((select public.is_coach()));

-- Food illustrations only; no student names or personal photos in object keys.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('diet-meal-images','diet-meal-images',true,10485760,array['image/jpeg','image/png','image/webp']);
create policy diet_meal_images_upload on storage.objects
for insert to authenticated with check (
 bucket_id='diet-meal-images' and (select public.is_coach())
 and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy diet_meal_images_storage_read on storage.objects
for select to authenticated using (
 bucket_id='diet-meal-images' and (select public.is_coach())
);
create policy diet_meal_images_cleanup on storage.objects
for delete to authenticated using (
 bucket_id='diet-meal-images' and (select public.is_coach())
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and not exists (select 1 from public.diet_meal_images i where i.object_path=storage.objects.name)
);
