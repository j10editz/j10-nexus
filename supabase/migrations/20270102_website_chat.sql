-- Website chat. The id is public: it sits in the code on the business's own page. It only names a chat window.
alter table public.bot_configurations
  add column if not exists web_chat_id uuid not null default gen_random_uuid(),
  add column if not exists web_chat_on boolean not null default false;

create unique index if not exists uq_bot_configurations_web_chat on public.bot_configurations (web_chat_id);

-- One conversation per visitor, even when two messages arrive together.
create unique index if not exists uq_inbox_threads_web_chat
  on public.inbox_threads (workspace_id, external_thread_id)
  where channel = 'webchat' and external_thread_id like 'wc:%';

notify pgrst, 'reload schema';
