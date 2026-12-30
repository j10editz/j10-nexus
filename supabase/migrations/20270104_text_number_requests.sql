-- What phone carriers ask for before a business can send texts. One request per business.
-- The tax number itself is never stored here, only whether the business has one.
create table if not exists public.text_number_requests (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'waiting', 'approved')),
  details jsonb not null,
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only the server reads and writes it, after checking who is asking.
alter table public.text_number_requests enable row level security;
revoke all on public.text_number_requests from public, anon, authenticated;
grant select, insert, update, delete on public.text_number_requests to service_role;

notify pgrst, 'reload schema';
