-- Thawlo revival touches: track touch count + last touch for cadence/stop-on-reply.
-- Safe/idempotent. Code works before this runs (new columns are optional reads).
alter table public.clients add column if not exists touch_count int not null default 0;
alter table public.clients add column if not exists last_touch_at timestamptz;
alter table public.clients add column if not exists sequence_started_at timestamptz;
alter table public.followups add column if not exists touch_no int;
create index if not exists clients_user_stage_silence_idx on public.clients(user_id, stage, last_contact_at);
create index if not exists followups_user_due_idx on public.followups(user_id, status, due_at);
grant all on public.clients, public.followups to service_role;
