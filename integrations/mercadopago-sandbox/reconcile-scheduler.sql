-- Run ONLY in isolated sandbox project zbwxsqsapeitpdwpcxay; not production.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create table public.mp_sandbox_reconcile_control (id boolean primary key default true check(id), token_hash text not null, last_success timestamptz);
alter table public.mp_sandbox_reconcile_control enable row level security;
revoke all on public.mp_sandbox_reconcile_control from public,anon,authenticated;
grant select,update on public.mp_sandbox_reconcile_control to service_role;
do $$ declare k text:=encode(extensions.gen_random_bytes(32),'hex'); begin
 perform vault.create_secret(k,'mp_sandbox_reconcile_scheduler_token','Sandbox only');
 insert into public.mp_sandbox_reconcile_control(id,token_hash) values(true,encode(extensions.digest(k,'sha256'),'hex'));
end $$;
select cron.schedule('mp-sandbox-reconcile','*/15 * * * *',$job$
select net.http_post(url:='https://zbwxsqsapeitpdwpcxay.supabase.co/functions/v1/mercadopago-sandbox?reconcile=1',headers:=jsonb_build_object('content-type','application/json','x-mp-reconcile',(select decrypted_secret from vault.decrypted_secrets where name='mp_sandbox_reconcile_scheduler_token')),body:='{}'::jsonb,timeout_milliseconds:=30000);
$job$);
