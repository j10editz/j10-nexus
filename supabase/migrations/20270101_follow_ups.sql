-- Estimate follow-up, automatic review requests, and the owner's morning summary.

alter table public.bot_configurations
  add column if not exists follow_ups jsonb not null default '{}'::jsonb,
  add column if not exists digest_on date;

alter table public.contacts add column if not exists review_asked_at timestamptz;
alter table public.crm_bookings add column if not exists completed_at timestamptz;

create table if not exists public.estimate_follow_ups (
  thread_id uuid primary key references public.inbox_threads (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  sent_at timestamptz not null default now(),
  follow_ups smallint not null default 0,
  last_follow_up_at timestamptz,
  status text not null default 'open' check (status in ('open', 'answered', 'closed'))
);
create index if not exists idx_estimate_follow_ups_workspace on public.estimate_follow_ups (workspace_id);
create index if not exists idx_estimate_follow_ups_open on public.estimate_follow_ups (sent_at) where status = 'open';

-- Only the server reads and writes it, after checking who is asking.
alter table public.estimate_follow_ups enable row level security;
revoke all on public.estimate_follow_ups from public, anon, authenticated;
grant select, insert, update, delete on public.estimate_follow_ups to service_role;

-- Bookings finished before today stay without a date, so old customers are never asked for a review.
create or replace function public.track_booking_done()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists trg_track_booking_done on public.crm_bookings;
create trigger trg_track_booking_done before update on public.crm_bookings
  for each row execute function public.track_booking_done();

create index if not exists idx_crm_bookings_completed on public.crm_bookings (completed_at) where completed_at is not null;

-- What to do with each open estimate: tell the owner about an answer, close it, or write to the customer.
create or replace function public.estimates_to_act()
returns table (thread_id uuid, workspace_id uuid, sent_at timestamptz, follow_ups smallint, action text)
language sql
stable
set search_path = ''
as $$
  select * from (
    select e.thread_id, e.workspace_id, e.sent_at, e.follow_ups,
      case
        when exists (
          select 1 from public.crm_bookings b
          where b.workspace_id = e.workspace_id and b.thread_id = e.thread_id and b.created_at > e.sent_at
            and b.status in ('pending', 'scheduled', 'completed')
        ) then 'close'
        when c.deal_stage in ('won', 'churned') or t.metadata ->> 'optedOut' = 'true' then 'close'
        when exists (
          select 1 from public.inbox_messages m
          where m.workspace_id = e.workspace_id and m.thread_id = e.thread_id and m.direction = 'inbound' and m.created_at > e.sent_at
        ) then 'answered'
        when e.sent_at < now() - interval '21 days' then 'close'
        -- Somebody wrote to this customer today already.
        when exists (
          select 1 from public.inbox_messages m
          where m.workspace_id = e.workspace_id and m.thread_id = e.thread_id and m.direction = 'outbound' and m.created_at > now() - interval '20 hours'
        ) then null
        when e.follow_ups = 0 and e.sent_at <= now() - interval '2 days' then 'write'
        when e.follow_ups = 1 and e.sent_at <= now() - interval '5 days' and e.last_follow_up_at <= now() - interval '2 days' then 'write'
      end as action
    from public.estimate_follow_ups e
    join public.inbox_threads t on t.id = e.thread_id
    left join public.contacts c on c.id = t.contact_id
    where e.status = 'open'
  ) found
  where found.action is not null
  order by found.sent_at
  limit 500;
$$;
revoke all on function public.estimates_to_act() from public, anon, authenticated;
grant execute on function public.estimates_to_act() to service_role;

-- The numbers in the owner's morning summary. No customer details.
create or replace function public.owner_digest(p_workspace_id uuid, p_yesterday timestamptz, p_today timestamptz, p_tomorrow timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with bookings as (
    select * from public.crm_bookings b where b.workspace_id = p_workspace_id
  ), threads as (
    select * from public.inbox_threads t where t.workspace_id = p_workspace_id
  )
  select jsonb_build_object(
    'visits', (select count(*) from bookings where status = 'scheduled' and scheduled_at >= p_today and scheduled_at < p_tomorrow),
    'first_visit', (select min(scheduled_at) from bookings where status = 'scheduled' and scheduled_at >= p_today and scheduled_at < p_tomorrow),
    'new_customers', (select count(*) from threads where created_at >= p_yesterday and created_at < p_today),
    'messages', (
      select count(*) from public.inbox_messages m
      where m.workspace_id = p_workspace_id and m.direction = 'inbound' and m.created_at >= p_yesterday and m.created_at < p_today
    ),
    'booked', (select count(*) from bookings where status in ('pending', 'scheduled', 'completed') and created_at >= p_yesterday and created_at < p_today),
    'to_approve', (select count(*) from bookings where status = 'pending' and scheduled_at > now()),
    'waiting', (select count(*) from threads where status = 'active' and unread_count > 0 and (metadata ->> 'humanHandoff' = 'true' or metadata ->> 'aiBotEnabled' = 'false')),
    'not_closed', (select count(*) from bookings where status = 'scheduled' and scheduled_at >= p_today - interval '7 days' and scheduled_at < p_today)
  );
$$;
revoke all on function public.owner_digest(uuid, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.owner_digest(uuid, timestamptz, timestamptz, timestamptz) to service_role;

notify pgrst, 'reload schema';
