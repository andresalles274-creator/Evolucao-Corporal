create table public.mp_live_webhook_inbox (
 event_key text primary key check(event_key ~ '^[a-f0-9]{64}$'),
 topic text not null check(topic in ('payment','subscription_preapproval','subscription_authorized_payment','subscription_preapproval_plan')),
 resource_id text not null check(resource_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 live_mode boolean,
 received_at timestamptz not null default now(),
 processed_at timestamptz
);
alter table public.mp_live_webhook_inbox enable row level security;
revoke all on public.mp_live_webhook_inbox from public,anon,authenticated;
grant select,insert,update on public.mp_live_webhook_inbox to service_role;
create index mp_live_webhook_unprocessed on public.mp_live_webhook_inbox(received_at) where processed_at is null;