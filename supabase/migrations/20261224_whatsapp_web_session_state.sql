-- Pilot WhatsApp Web session, one per workspace. Values are encrypted by the app.
create table if not exists public.whatsapp_web_session_state (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, key)
);

alter table public.whatsapp_web_session_state enable row level security;
revoke all on public.whatsapp_web_session_state from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_web_session_state to service_role;

drop policy if exists whatsapp_web_session_state_service_role on public.whatsapp_web_session_state;
create policy whatsapp_web_session_state_service_role
  on public.whatsapp_web_session_state for all to service_role
  using (true) with check (true);
