-- Thawlo Phase 1 ecosystem + Instantly BYO-key connector (2027-01-01).
-- Idempotent. RLS on, no anon/authenticated access; server API only.
create extension if not exists pgcrypto;

alter table public.clients add column if not exists segment text not null default 'warm'
  check (segment in ('warm','past','proposal'));
alter table public.clients add column if not exists next_step text
  check (next_step is null or char_length(next_step) <= 300);
alter table public.clients add column if not exists meeting_booked boolean not null default false;
alter table public.clients add column if not exists paid_at timestamptz;
alter table public.clients add column if not exists money_recovered numeric(12,2)
  check (money_recovered is null or (money_recovered >= 0 and money_recovered <= 10000000));
alter table public.clients add column if not exists reply_note text
  check (reply_note is null or char_length(reply_note) <= 2000);
create index if not exists clients_user_segment_idx on public.clients(user_id, segment, stage);

alter table public.profiles add column if not exists booking_url text;
alter table public.profiles add column if not exists payment_url text;

create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'My API key' check (char_length(name) between 1 and 80),
  key_hash text not null unique,
  key_prefix text not null,
  scopes text not null default 'read' check (scopes in ('read','read_write')),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists api_keys_user_idx on public.api_keys(user_id, created_at desc);

create table if not exists public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (char_length(url) <= 500),
  secret text not null,
  events text not null default 'client.created,touch.due,client.replied,client.won,client.lost',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists webhook_endpoints_user_idx on public.webhook_endpoints(user_id);

create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint_id uuid references public.webhook_endpoints(id) on delete cascade,
  event text not null,
  status int,
  ok boolean not null default false,
  detail text check (detail is null or char_length(detail) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists webhook_deliveries_user_idx on public.webhook_deliveries(user_id, created_at desc);

create table if not exists public.instantly_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  api_key_enc text not null,
  workspace_label text,
  webhook_secret text not null,
  status text not null default 'connected',
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.instantly_campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  campaign_id text,
  campaign_name text,
  lead_email text,
  status text not null default 'draft',
  last_polled_at timestamptz,
  last_result text check (last_result is null or char_length(last_result) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists instantly_campaigns_user_idx on public.instantly_campaigns(user_id, created_at desc);

alter table public.api_keys enable row level security;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_deliveries enable row level security;
alter table public.instantly_connections enable row level security;
alter table public.instantly_campaigns enable row level security;
revoke all on public.api_keys, public.webhook_endpoints, public.webhook_deliveries,
  public.instantly_connections, public.instantly_campaigns from anon, authenticated;
grant select, insert, update, delete on public.api_keys, public.webhook_endpoints,
  public.webhook_deliveries, public.instantly_connections, public.instantly_campaigns to service_role;
grant all on public.clients, public.followups, public.profiles to service_role;

insert into public.site_settings (key, value) values
  ('ecosystem_on','on'), ('instantly_on','on'), ('api_on','on')
on conflict (key) do nothing;
