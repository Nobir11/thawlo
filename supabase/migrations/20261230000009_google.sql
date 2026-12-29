create table if not exists public.google_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 google_email text, access_token_enc text not null, refresh_token_enc text,
 expires_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.google_connections enable row level security;
revoke all on public.google_connections from anon, authenticated;
grant select,insert,update,delete on public.google_connections to service_role;
