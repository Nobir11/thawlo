-- Personalized Thawlo invoice/receipt + full billing activity history.
-- Real Gumroad amount/offer/cancel/refund facts live on the entitlement row;
-- every billing event (payment, cancel, refund, dispute, trial) is logged.
alter table public.entitlements add column if not exists amount_cents int;
alter table public.entitlements add column if not exists currency text not null default 'USD';
alter table public.entitlements add column if not exists offer_code text;
alter table public.entitlements add column if not exists product_permalink text;
alter table public.entitlements add column if not exists cancelled_at timestamptz;
alter table public.entitlements add column if not exists refunded_at timestamptz;

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text not null,
  provider text not null default 'gumroad',
  provider_sale_id text,
  event text not null,
  detail text,
  amount_cents int,
  created_at timestamptz not null default now()
);
create index if not exists billing_events_email_idx on public.billing_events (lower(email), created_at desc);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;
grant all on public.billing_events to service_role;
