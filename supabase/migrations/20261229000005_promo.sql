-- Thawlo promo codes. Run once in Supabase SQL Editor (thawlo project).
-- Promo NEVER grants access: checkout stays on Gumroad (card required),
-- access only from the verified Gumroad webhook. This table only
-- controls which offer codes the site will pass to Gumroad.
create table if not exists public.promo_codes (
  code text primary key check (code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
  percent_off int not null check (percent_off between 1 and 100),
  plan text not null default 'both' check (plan in ('monthly','founding','both')),
  max_uses int check (max_uses is null or max_uses > 0),
  uses_count int not null default 0 check (uses_count >= 0),
  expires_at timestamptz,
  active boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.promo_uses (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.promo_codes(code) on delete cascade,
  sale_id text not null unique,
  email text,
  plan text,
  created_at timestamptz not null default now()
);
create index if not exists promo_uses_code_idx on public.promo_uses (code, created_at desc);
alter table public.promo_codes enable row level security;
alter table public.promo_uses enable row level security;
revoke all on public.promo_codes from anon, authenticated;
revoke all on public.promo_uses from anon, authenticated;
grant select, insert, update, delete on public.promo_codes, public.promo_uses to service_role;

-- Atomic claim: one row per Gumroad sale_id (replay-safe), counter only
-- moves when under max_uses. Returns true only when this call claimed.
create or replace function public.claim_promo_use(p_code text, p_sale_id text, p_email text, p_plan text)
returns boolean language plpgsql security definer set search_path = public as $$
declare claimed int;
begin
  insert into public.promo_uses (code, sale_id, email, plan)
  values (upper(p_code), p_sale_id, lower(p_email), p_plan)
  on conflict (sale_id) do nothing;
  if not found then return false; end if;
  update public.promo_codes
     set uses_count = uses_count + 1, updated_at = now()
   where code = upper(p_code)
     and (max_uses is null or uses_count < max_uses);
  get diagnostics claimed = row_count;
  return claimed > 0;
end $$;
revoke all on function public.claim_promo_use(text,text,text,text) from public, anon, authenticated;
grant execute on function public.claim_promo_use(text,text,text,text) to service_role;

-- Webhook idempotency: one entitlement row per provider sale.
create unique index if not exists entitlements_provider_sale_uidx
  on public.entitlements (provider, provider_sale_id);
