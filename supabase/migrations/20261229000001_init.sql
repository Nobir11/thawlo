-- Thawlo core schema. Apply in Supabase SQL editor or `supabase db push`.
-- Security model: RLS on every table, owner-only reads, NO client writes.
-- All writes go through Next.js API routes using the service-role key
-- (server-only env var, never shipped to the browser).

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text,
  voice_profile jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text not null,
  plan text not null check (plan in ('founding', 'monthly', 'trial')),
  status text not null default 'active' check (status in ('active', 'refunded', 'cancelled', 'expired')),
  runs_per_month int not null default 25, -- for trial: total cap (5)
  expires_at timestamptz, -- trial: now()+7 days; null = no expiry
  provider text not null check (provider in ('gumroad', 'whop', 'paddle', 'manual', 'trial')),
  provider_sale_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_sale_id)
);
create index entitlements_email_idx on public.entitlements (lower(email));
create index entitlements_user_idx on public.entitlements (user_id);

create table public.revivals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Data minimization: store the diagnosis, not the raw thread, by default.
  -- thread_text is only saved when the user explicitly opts in.
  thread_text text,
  score int check (score between 0 and 100),
  verdict text,
  diagnosis jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'sent', 'replied', 'closed')),
  created_at timestamptz not null default now()
);
create index revivals_user_idx on public.revivals (user_id, created_at desc);

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  source text,
  created_at timestamptz not null default now()
);

create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  email text,
  kind text not null default 'diagnosis',
  created_at timestamptz not null default now()
);
create index usage_user_month_idx on public.usage_events (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.entitlements enable row level security;
alter table public.revivals enable row level security;
alter table public.waitlist enable row level security;
alter table public.usage_events enable row level security;

-- Owner-only reads. No insert/update/delete policies for anon/authenticated:
-- the service role (API routes only) bypasses RLS for writes.
create policy "own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "own entitlements" on public.entitlements
  for select using (auth.uid() = user_id or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy "own revivals" on public.revivals
  for select using (auth.uid() = user_id);
create policy "own usage" on public.usage_events
  for select using (auth.uid() = user_id);
-- waitlist: no client policy at all (service-role only).

-- Auto-create a profile row on signup (Google or magic link).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  -- Link any entitlement bought with this email before signup.
  update public.entitlements set user_id = new.id, updated_at = now()
  where user_id is null and lower(email) = lower(new.email) and status = 'active';
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- PostgREST service_role needs table privileges (RLS bypass is not enough).
grant select, insert, update, delete on public.profiles, public.entitlements, public.revivals, public.waitlist, public.usage_events to service_role;
grant select on public.profiles, public.entitlements, public.revivals, public.usage_events to authenticated;
