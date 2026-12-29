-- Thawlo outcome learning: one trainable row per revival status change.
-- OPTIONAL. The app works without this: score calibration falls back to
-- revivals.status (replied/closed). Run once in Supabase SQL Editor
-- (thawlo project) or `supabase db push`. Safe to re-run.
--
-- Each row pairs what Thawlo predicted (predicted_score + signals) with
-- what actually happened (outcome), per user. That is the dataset a
-- future model could learn from; today it only drives the bounded
-- per-user score nudge in lib/outcome-learning.ts. No raw thread text.
--
-- Security model (same as clients/followups): RLS on, NO anon or
-- authenticated access. All reads/writes go through Next.js API routes
-- using the service-role key, filtered by the verified user_id.

create extension if not exists pgcrypto;

create table if not exists public.outcome_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  revival_id uuid references public.revivals (id) on delete set null,
  outcome text not null
    check (outcome in ('draft', 'sent', 'replied', 'closed')),
  previous_status text
    check (previous_status is null
           or previous_status in ('draft', 'sent', 'replied', 'closed')),
  -- Score shown to the user when this client was checked (0-100).
  predicted_score int check (predicted_score between 0 and 100),
  -- Deterministic signals at check time:
  -- {daysSilent,lastSender,unansweredQuestion,priceMentioned}
  signals jsonb not null default '{}'::jsonb,
  -- Extra trainable features, e.g. {source,provider,baseScore}.
  features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists outcome_events_user_time_idx
  on public.outcome_events (user_id, created_at desc);
create index if not exists outcome_events_user_outcome_idx
  on public.outcome_events (user_id, outcome, created_at desc);
create index if not exists outcome_events_revival_idx
  on public.outcome_events (revival_id);

alter table public.outcome_events enable row level security;
-- No client policies: service role (server API only) reads/writes.
revoke all on public.outcome_events from anon, authenticated;
grant select, insert, update, delete on public.outcome_events to service_role;
