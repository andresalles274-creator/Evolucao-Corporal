-- Device secrets are never exposed to the browser or to coach list responses.
create table if not exists public.student_device_requests (
 id uuid primary key default gen_random_uuid(),
 secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
 email text not null,
 user_id uuid references auth.users(id),
 payload jsonb,
 device_label text not null default '',
 ip_hash text not null,
 approval_code text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
 status text not null default 'pending' check(status in ('pending','approved','issuing','consumed','denied')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '7 days',
 decided_by uuid references auth.users(id),
 decided_at timestamptz
);
alter table public.student_device_requests enable row level security;
revoke all on public.student_device_requests from anon,authenticated;
grant all on public.student_device_requests to service_role;
create index if not exists student_device_requests_user on public.student_device_requests(user_id);
create index if not exists student_device_requests_coach on public.student_device_requests(decided_by);
create index if not exists student_device_requests_email_created on public.student_device_requests(email,created_at);
create index if not exists student_device_requests_ip_created on public.student_device_requests(ip_hash,created_at);

create or replace function public.request_student_device(p_email text,p_hash text,p_payload jsonb,p_label text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.student_device_requests; uid uuid; clean jsonb; mail text:=lower(btrim(p_email));
begin
 if mail is null or length(mail)>254 or mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Informe um e-mail válido.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(mail,760));
 select * into r from public.student_device_requests where secret_hash=p_hash;
 if found then
  if r.email<>mail then raise exception 'Solicitação inválida.'; end if;
  return jsonb_build_object('id',r.id,'code',r.approval_code,'status',r.status);
 end if;
 if (select count(*) from public.student_device_requests where email=mail and created_at>now()-interval '1 hour')>=5
 or (select count(*) from public.student_device_requests where ip_hash=p_ip_hash and created_at>now()-interval '1 hour')>=30 then raise exception 'Muitas solicitações. Aguarde para tentar novamente.'; end if;
 select id into uid from auth.users where lower(email)=mail;
 if uid is not null and exists(select 1 from public.coach_users where user_id=uid) then raise exception 'Use a entrada do Coach para esta conta.'; end if;
 if p_payload is not null then clean:=ec_private.validate_student_intake(p_payload); end if;
 if uid is null and clean is null then raise exception 'Confira seu e-mail ou preencha o cadastro de aluno.'; end if;
 insert into public.student_device_requests(secret_hash,email,user_id,payload,device_label,ip_hash)
 values(p_hash,mail,uid,clean,left(coalesce(p_label,''),180),p_ip_hash) returning * into r;
 return jsonb_build_object('id',r.id,'code',r.approval_code,'status',r.status);
end $$;
revoke all on function public.request_student_device(text,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.request_student_device(text,text,jsonb,text,text) to service_role;

create or replace function public.student_device_account(p_email text)
returns uuid language sql security definer set search_path='' as $$
 select u.id from auth.users u where lower(u.email)=lower(p_email)
 and not exists(select 1 from public.coach_users c where c.user_id=u.id);
$$;
revoke all on function public.student_device_account(text) from public,anon,authenticated;
grant execute on function public.student_device_account(text) to service_role;

create or replace function public.list_student_device_requests()
returns table(id uuid,email text,user_id uuid,full_name text,device_label text,approval_code text,created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_coach() then raise exception 'Somente o Coach pode consultar solicitações.'; end if;
 return query select r.id,r.email,r.user_id,coalesce(p.full_name,r.payload->>'full_name','Aluno'),r.device_label,r.approval_code,r.created_at
 from public.student_device_requests r left join public.profiles p on p.user_id=r.user_id
 where r.status='pending' and r.expires_at>now() order by r.created_at limit 100;
end $$;
revoke all on function public.list_student_device_requests() from public,anon;
grant execute on function public.list_student_device_requests() to authenticated;

create or replace function public.approve_student_device(p_request uuid,p_user uuid,p_coach uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare r public.student_device_requests;
begin
 if not exists(select 1 from public.coach_users where user_id=p_coach) then raise exception 'Somente o Coach pode permitir acesso.'; end if;
 select * into r from public.student_device_requests where id=p_request for update;
 if not found or r.status<>'pending' or r.expires_at<=now() then raise exception 'Solicitação encerrada ou expirada.'; end if;
 if not exists(select 1 from auth.users u join public.profiles p on p.user_id=u.id where u.id=p_user and lower(u.email)=r.email and p.is_active=true)
 or exists(select 1 from public.coach_users where user_id=p_user) then raise exception 'Conta indisponível. Confira o cadastro do aluno.'; end if;
 if r.payload is not null and not exists(select 1 from public.student_intakes where user_id=p_user) then
  perform ec_private.persist_student_intake(p_user,r.email,r.payload);
 end if;
 insert into public.student_access_controls(user_id,is_suspended) values(p_user,false)
 on conflict(user_id) do update set is_suspended=false,updated_at=now();
 update public.student_device_requests set user_id=p_user,status='approved',decided_by=p_coach,decided_at=now(),expires_at=now()+interval '1 day' where id=p_request;
 return true;
end $$;
revoke all on function public.approve_student_device(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.approve_student_device(uuid,uuid,uuid) to service_role;

-- Every future student starts denied, including accounts created through older clients.
create or replace function ec_private.student_waits_for_coach()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.student_access_controls(user_id,is_suspended) values(new.user_id,true) on conflict(user_id) do nothing;
 return new;
end $$;
create trigger student_waits_for_coach after insert on public.profiles for each row execute function ec_private.student_waits_for_coach();

create or replace function public.set_student_suspension(target_user_id uuid,suspend_access boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_coach() then raise exception 'Somente o Coach pode suspender ou reativar acessos.'; end if;
 if target_user_id is null or target_user_id=auth.uid() or exists(select 1 from public.coach_users where user_id=target_user_id) then raise exception 'Esta conta não pode ser suspensa por essa opção.'; end if;
 if not exists(select 1 from public.profiles where user_id=target_user_id and is_active=true) then raise exception 'Aluno não encontrado ou excluído da consultoria.'; end if;
 insert into public.student_access_controls(user_id,is_suspended,updated_at) values(target_user_id,suspend_access,now())
 on conflict(user_id) do update set is_suspended=excluded.is_suspended,updated_at=now();
 if suspend_access then
  update public.student_device_requests set status='denied',decided_by=auth.uid(),decided_at=now()
  where user_id=target_user_id and status in ('pending','approved','issuing');
 end if;
 return suspend_access;
end $$;

-- Supplement the existing restrictive gates on workouts, diets, photos, and messages.
do $$ declare t text; begin
 foreach t in array array['daily_checkins','training_checkins','student_intakes','student_intake_files','featured_exercise_videos'] loop
  execute format('create policy student_account_access_gate on public.%I as restrictive for all to authenticated using (public.student_has_access()) with check (public.student_has_access())',t);
 end loop;
end $$;

