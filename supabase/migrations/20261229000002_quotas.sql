-- Thawlo quotas + sprint plan. Code already works without this (sprint is
-- stored as monthly+expiry); run it to make the schema explicit and safe.
-- Safe to run once in Supabase SQL editor.

-- Allow explicit sprint plan value for future grants.
alter table public.entitlements drop constraint if exists entitlements_plan_check;
alter table public.entitlements add constraint entitlements_plan_check
  check (plan in ('founding','monthly','trial','sprint'));

-- Quota counting indexes (daily/monthly usage per user).
create index if not exists usage_user_kind_time_idx
  on public.usage_events (user_id, kind, created_at desc);
create index if not exists revivals_user_status_idx
  on public.revivals (user_id, status, created_at desc);

-- Ensure service_role table privileges (RLS bypass alone is not enough).
grant select, insert, update, delete
  on public.profiles, public.entitlements, public.revivals, public.waitlist, public.usage_events
  to service_role;
grant select on public.profiles, public.entitlements, public.revivals, public.usage_events
  to authenticated;
