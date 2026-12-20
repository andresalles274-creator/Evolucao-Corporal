-- Additive migration: existing raw skinfold records remain intact.
alter table public.coach_intake_visits
  add column if not exists linked_student_id uuid references public.profiles(user_id) on delete set null;
create index if not exists coach_intake_visits_linked_student_idx on public.coach_intake_visits(linked_student_id);

alter table public.skinfolds
  add column if not exists assessment_age integer,
  add column if not exists assessment_gender text,
  add column if not exists assessment_weight numeric,
  add column if not exists sum_mm numeric,
  add column if not exists body_fat_pct numeric,
  add column if not exists fat_mass_kg numeric,
  add column if not exists fat_free_mass_kg numeric;

-- Only the professional may create, correct or remove professional assessments.
-- Keep the existing student ownership and access gate policies for reading.
create policy skinfolds_professional_insert on public.skinfolds as restrictive for insert to authenticated
  with check ((select public.is_coach()));
create policy skinfolds_professional_update on public.skinfolds as restrictive for update to authenticated
  using ((select public.is_coach())) with check ((select public.is_coach()));
create policy skinfolds_professional_delete on public.skinfolds as restrictive for delete to authenticated
  using ((select public.is_coach()));

-- Compute in the database, never trust client-supplied results.
-- Jackson & Pollock (1978), Jackson, Pollock & Ward (1980); Siri (1956).
create or replace function public.calculate_skinfold_assessment()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  folds numeric[];
  s numeric;
  density numeric;
  a numeric;
  b numeric;
  c numeric;
  d numeric;
begin
  if new.assessment_age is null and new.assessment_gender is null and new.assessment_weight is null then
    new.sum_mm := null; new.body_fat_pct := null; new.fat_mass_kg := null; new.fat_free_mass_kg := null;
    return new; -- historical raw data, no retrospective estimate
  end if;
  if new.assessment_gender is null or new.assessment_gender not in ('male','female')
      or new.assessment_age is null or new.assessment_age < 18
      or new.assessment_age > (case when new.assessment_gender='male' then 61 else 55 end)
      or new.assessment_weight is null or not (new.assessment_weight between 1 and 500) then
    raise exception 'Confira peso, sexo de referência e idade (homens 18–61; mulheres 18–55).';
  end if;
  if new.protocol='Jackson & Pollock — 7 dobras' then
    folds := array[new.chest,new.midaxillary,new.triceps,new.subscapular,new.suprailiac,new.abdominal,new.thigh];
    if new.assessment_gender='male' then
      a:=1.112; b:=0.00043499; c:=0.00000055; d:=0.00028826;
    else
      a:=1.097; b:=0.00046971; c:=0.00000056; d:=0.00012828;
    end if;
  elsif new.protocol='Jackson & Pollock — 3 dobras' then
    new.midaxillary:=null; new.subscapular:=null;
    if new.assessment_gender='male' then
      folds:=array[new.chest,new.abdominal,new.thigh]; new.triceps:=null; new.suprailiac:=null;
      a:=1.10938; b:=0.0008267; c:=0.0000016; d:=0.0002574;
    else
      folds:=array[new.triceps,new.suprailiac,new.thigh]; new.chest:=null; new.abdominal:=null;
      a:=1.0994921; b:=0.0009929; c:=0.0000023; d:=0.0001392;
    end if;
  else
    raise exception 'Protocolo inválido.';
  end if;
  if exists(select 1 from unnest(folds) as f(v) where v is null or not (v between 0.1 and 100)) then
    raise exception 'Preencha todas as dobras do protocolo em milímetros (0,1 a 100).';
  end if;
  select sum(v) into s from unnest(folds) as f(v);
  if s >= b/(2*c) then raise exception 'Soma de dobras fora da faixa de cálculo. Confira as medidas.'; end if;
  density := a-b*s+c*s*s-d*new.assessment_age;
  if density <= 0 or 495/density-450 <= 0 or 495/density-450 >= 100 then
    raise exception 'Resultado fora da faixa de cálculo. Confira as medidas.';
  end if;
  new.sum_mm := round(s,2);
  new.body_fat_pct := round(495/density-450,2);
  new.fat_mass_kg := round(new.assessment_weight*(495/density-450)/100,2);
  new.fat_free_mass_kg := round(new.assessment_weight-new.fat_mass_kg,2);
  return new;
end;
$$;
create trigger skinfolds_calculate_assessment before insert or update on public.skinfolds
for each row execute function public.calculate_skinfold_assessment();
