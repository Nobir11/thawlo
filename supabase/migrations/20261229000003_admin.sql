-- Thawlo admin CRM/CMS: site settings + feedback. Safe to run once.
create table if not exists public.site_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  email text,
  message text not null,
  created_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
alter table public.feedback enable row level security;
-- No client policies: service role (server API only) reads/writes.
grant select, insert, update, delete on public.site_settings, public.feedback to service_role;
insert into public.site_settings (key, value) values
  ('announcement',''), ('founding_spots',''), ('maintenance',''),
  ('popup_on','on'), ('popup_title',''), ('popup_text',''),
  ('popup_cta',''), ('popup_delay_sec','45')
on conflict (key) do nothing;
