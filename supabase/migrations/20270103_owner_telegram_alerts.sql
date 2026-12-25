-- Alerts on the owner's own Telegram. One row per person and business; the one-time code is stored as a fingerprint.
create table if not exists public.owner_telegram_links (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text,
  code_hash text unique,
  code_expires_at timestamptz,
  linked_at timestamptz,
  primary key (workspace_id, user_id)
);
create index if not exists idx_owner_telegram_links_chat on public.owner_telegram_links (chat_id) where chat_id is not null;
create index if not exists idx_owner_telegram_links_user on public.owner_telegram_links (user_id);

-- Only the server reads and writes it, after checking who is asking.
alter table public.owner_telegram_links enable row level security;
revoke all on public.owner_telegram_links from public, anon, authenticated;
grant select, insert, update, delete on public.owner_telegram_links to service_role;

notify pgrst, 'reload schema';
