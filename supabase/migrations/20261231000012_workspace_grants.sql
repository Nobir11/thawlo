-- Fix: workspace tables were created without service_role grants,
-- so admin/API writes could be refused by PostgREST. Safe re-run.
grant select, insert, update, delete on public.workspaces, public.workspace_members to service_role;
