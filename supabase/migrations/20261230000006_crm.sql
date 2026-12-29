-- Thawlo personal CRM: clients + follow-ups + richer profile.
-- Run once in Supabase SQL Editor (thawlo project), or `supabase db push`.
-- Safe to re-run: every statement is idempotent.
--
-- Security model (same as promo_codes): RLS on, NO anon/authenticated
-- access at all. All reads/writes go through Next.js API routes using the
-- service-role key, which filters every query by the verified user_id.
-- Until this runs, /api/clients and /api/followups return empty lists with
-- setupNeeded=true instead of crashing, and profile social fields are kept
-- inside profiles.voice_profile jsonb so nothing typed is lost.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- clients
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  company text check (company is null or char_length(company) <= 160),
  email text check (email is null or char_length(email) <= 200),
  phone text check (phone is null or char_length(phone) <= 40),
  linkedin_url text check (linkedin_url is null or char_length(linkedin_url) <= 500),
  social_url text check (social_url is null or char_length(social_url) <= 500),
  stage text not null default 'silent'
    check (stage in ('silent', 'following', 'replied', 'won', 'lost')),
  deal_value numeric(12, 2) check (deal_value is null or (deal_value >= 0 and deal_value <= 10000000)),
  notes text check (notes is null or char_length(notes) <= 2000),
  last_contact_at timestamptz,
  next_followup_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clients_user_stage_idx
  on public.clients (user_id, stage, next_followup_at);
create index if not exists clients_user_updated_idx
  on public.clients (user_id, updated_at desc);

-- -------------------------------------------------------------- followups
create table if not exists public.followups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Nullable so a general follow-up (no client yet) is allowed.
  -- Deleting a client deletes its follow-ups.
  client_id uuid references public.clients (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  message text check (message is null or char_length(message) <= 2000),
  due_at timestamptz not null default now(),
  status text not null default 'pending'
    check (status in ('pending', 'done', 'skipped')),
  channel text not null default 'email'
    check (channel in ('email', 'linkedin', 'instagram', 'whatsapp', 'x', 'call', 'other')),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists followups_user_due_idx
  on public.followups (user_id, status, due_at);
create index if not exists followups_client_idx
  on public.followups (client_id);

-- ------------------------------------------------------- profile extras
alter table public.profiles add column if not exists linkedin_url text;
alter table public.profiles add column if not exists website text;
alter table public.profiles add column if not exists instagram_url text;
alter table public.profiles add column if not exists x_url text;
alter table public.profiles add column if not exists headline text;
alter table public.profiles add column if not exists goal text;

-- ------------------------------------------------------------- updated_at
create or replace function public.thawlo_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists clients_set_updated_at on public.clients;
create trigger clients_set_updated_at
  before update on public.clients
  for each row execute function public.thawlo_set_updated_at();

-- ------------------------------------------------------------------- RLS
alter table public.clients enable row level security;
alter table public.followups enable row level security;
-- No client policies: service role (server API only) reads/writes,
-- and every API query is filtered by the verified user_id.
revoke all on public.clients from anon, authenticated;
revoke all on public.followups from anon, authenticated;
grant select, insert, update, delete on public.clients, public.followups to service_role;
