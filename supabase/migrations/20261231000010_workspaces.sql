-- Real workspaces: organization + members (supervisor/member) + invites.
-- RLS on, no anon/authenticated access; API routes use service role and
-- filter by verified user_id (same model as clients/promo).
create extension if not exists pgcrypto;
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  email text not null check (char_length(email) <= 200),
  role text not null default 'member' check (role in ('owner','supervisor','member')),
  status text not null default 'invited' check (status in ('invited','active')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, email)
);
create index if not exists workspaces_owner_idx on public.workspaces(owner_id);
create index if not exists ws_members_user_idx on public.workspace_members(user_id, status);
create index if not exists ws_members_email_idx on public.workspace_members(lower(email), status);
alter table public.clients add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;
alter table public.followups add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;
alter table public.revivals add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;
alter table public.profiles add column if not exists active_workspace_id uuid references public.workspaces(id) on delete set null;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
revoke all on public.workspaces from anon, authenticated;
revoke all on public.workspace_members from anon, authenticated;
