-- Terms acceptance proof: when the user accepted, and which version.
-- API routes write these with the service role; until this runs, the app
-- keeps the same record inside profiles.voice_profile.__terms.
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists terms_version text;
