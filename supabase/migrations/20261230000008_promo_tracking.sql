-- Promo tracking: validate attempts, checkout clicks, sale amount.
-- Safe re-run. Service-role only, same model as promo_codes.
create extension if not exists pgcrypto;
create table if not exists public.promo_attempts (
  id uuid primary key default gen_random_uuid(),
  code text not null check (char_length(code) between 1 and 32),
  plan text check (plan in ('monthly','founding')),
  kind text not null check (kind in ('validate','checkout_click')),
  valid boolean not null default false,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists promo_attempts_code_idx on public.promo_attempts (code, created_at desc);
create index if not exists promo_attempts_time_idx on public.promo_attempts (created_at desc);
alter table public.promo_attempts enable row level security;
revoke all on public.promo_attempts from anon, authenticated;
grant select, insert, update, delete on public.promo_attempts to service_role;
alter table public.promo_uses add column if not exists amount_cents int;
alter table public.promo_uses add column if not exists percent_off int;
