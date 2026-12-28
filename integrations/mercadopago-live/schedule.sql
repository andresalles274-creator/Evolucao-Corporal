-- After the inbox and schema have been applied, initialize mp_live_control with enabled=false,
-- verified real seller ID and SHA-256 of a securely generated vault secret named
-- mp_live_reconcile_scheduler_token. Do not commit the seller credential or vault secret.
-- Apply only on the production project after function deployment.
select cron.schedule('mp-live-reconcile','*/5 * * * *',$job$
select net.http_post(url:='https://gfwdfskjoiyfrbqntkou.supabase.co/functions/v1/mercadopago-subscriptions?reconcile=1',headers:=jsonb_build_object('content-type','application/json','x-mp-reconcile',(select decrypted_secret from vault.decrypted_secrets where name='mp_live_reconcile_scheduler_token')),body:='{}'::jsonb,timeout_milliseconds:=120000);
$job$);