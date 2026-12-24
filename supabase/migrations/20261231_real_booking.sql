-- Real booking: opening hours, no double booking, reminders, Google Calendar, and the plan's two limits.

alter table public.bot_configurations
  add column if not exists booking jsonb not null default '{}'::jsonb,
  add column if not exists missed_call_text boolean not null default true;

alter table public.crm_bookings
  add column if not exists calendar_sync text not null default 'none',
  add column if not exists day_reminder_at timestamptz,
  add column if not exists hour_reminder_at timestamptz;

alter table public.crm_bookings drop constraint if exists chk_crm_bookings_status;
alter table public.crm_bookings add constraint chk_crm_bookings_status
  check (status in ('pending', 'scheduled', 'completed', 'canceled', 'rescheduled', 'no_show'));

alter table public.crm_bookings drop constraint if exists chk_crm_bookings_type;
alter table public.crm_bookings add constraint chk_crm_bookings_type
  check (booking_type in ('appointment', 'executive_walkthrough', 'discovery_call', 'technical_demo', 'closing_call', 'onboarding'));

alter table public.crm_bookings drop constraint if exists chk_crm_bookings_calendar_sync;
alter table public.crm_bookings add constraint chk_crm_bookings_calendar_sync
  check (calendar_sync in ('none', 'add', 'added', 'remove', 'removed'));

-- One customer message can never create two bookings, even when it is processed twice.
create unique index if not exists uq_crm_bookings_request
  on public.crm_bookings (workspace_id, (metadata ->> 'request_key'))
  where metadata ->> 'request_key' is not null;

create index if not exists idx_crm_bookings_upcoming
  on public.crm_bookings (scheduled_at) where status in ('pending', 'scheduled');

-- Keeps the owner's calendar right whichever screen changed the booking.
create or replace function public.track_booking_calendar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'scheduled' and (tg_op = 'INSERT' or old.status is distinct from 'scheduled') then
    new.calendar_sync := 'add';
  elsif tg_op = 'UPDATE' and new.status in ('canceled', 'rescheduled') and old.status not in ('canceled', 'rescheduled') then
    new.calendar_sync := case when old.calendar_sync in ('add', 'added') then 'remove' else 'none' end;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_booking_calendar on public.crm_bookings;
create trigger trg_booking_calendar
  before insert or update of status on public.crm_bookings
  for each row execute function public.track_booking_calendar();

-- The only way J10 takes a time. Two customers asking at once are handled one after the other.
-- Returns null when the time is full.
create or replace function public.reserve_booking(
  p_workspace_id uuid,
  p_starts_at timestamptz,
  p_minutes integer,
  p_capacity integer,
  p_booking jsonb,
  p_replace uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_ends_at timestamptz := p_starts_at + make_interval(mins => p_minutes);
  v_request text := nullif(p_booking #>> '{metadata,request_key}', '');
  v_busiest integer;
  v_id uuid;
begin
  if p_minutes is null or p_minutes <= 0 or p_minutes > 1440 then
    raise exception 'A booking needs a length between 1 minute and 24 hours.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('booking:' || p_workspace_id::text, 0));

  if v_request is not null then
    select b.id into v_id from public.crm_bookings b
    where b.workspace_id = p_workspace_id and b.metadata ->> 'request_key' = v_request;
    if found then return v_id; end if;
  end if;

  -- The most bookings that run at the same moment inside the requested time.
  with overlapping as (
    select b.scheduled_at as starts_at, b.scheduled_at + make_interval(mins => b.duration_minutes) as ends_at
    from public.crm_bookings b
    where b.workspace_id = p_workspace_id
      and b.status in ('pending', 'scheduled')
      and b.id is distinct from p_replace
      and b.scheduled_at < v_ends_at
      and b.scheduled_at + make_interval(mins => b.duration_minutes) > p_starts_at
  ),
  moments as (
    select p_starts_at as at union select o.starts_at from overlapping o where o.starts_at > p_starts_at
  )
  select coalesce(max((select count(*) from overlapping o where o.starts_at <= m.at and o.ends_at > m.at)), 0)
  into v_busiest from moments m;

  if v_busiest >= p_capacity then return null; end if;

  if p_replace is not null then
    update public.crm_bookings b set status = 'rescheduled', updated_at = now()
    where b.id = p_replace and b.workspace_id = p_workspace_id and b.status in ('pending', 'scheduled');
    if not found then raise exception 'The booking to move is no longer open.'; end if;
  end if;

  insert into public.crm_bookings (
    workspace_id, contact_id, thread_id, proposal_id, title, booking_type, scheduled_at,
    duration_minutes, meeting_url, status, notes, host_user_id, metadata
  ) values (
    p_workspace_id,
    (p_booking ->> 'contact_id')::uuid,
    (p_booking ->> 'thread_id')::uuid,
    (p_booking ->> 'proposal_id')::uuid,
    p_booking ->> 'title',
    coalesce(p_booking ->> 'booking_type', 'appointment'),
    p_starts_at,
    p_minutes,
    p_booking ->> 'meeting_url',
    coalesce(p_booking ->> 'status', 'scheduled'),
    p_booking ->> 'notes',
    (p_booking ->> 'host_user_id')::uuid,
    coalesce(p_booking -> 'metadata', '{}'::jsonb)
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.reserve_booking(uuid, timestamptz, integer, integer, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.reserve_booking(uuid, timestamptz, integer, integer, jsonb, uuid) to service_role;

-- What the plan counts. A conversation is one customer on one day with at least one automated reply.
-- Texts count the way carriers bill them: 160 plain characters, or 70 with emoji and special letters.
create or replace function public.workspace_plan_usage(p_workspace_id uuid, p_thread_id uuid default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with period as (
    select coalesce(
      (select s.current_period_start from public.workspace_subscriptions s where s.workspace_id = p_workspace_id),
      date_trunc('month', now())
    ) as starts_at
  ),
  sent as (
    select m.thread_id, m.created_at, m.content, t.channel,
      coalesce(m.metadata ->> 'isAiGenerated', m.metadata ->> 'is_ai_generated', 'false') = 'true' as automated
    from public.inbox_messages m
    join public.inbox_threads t on t.id = m.thread_id
    where m.workspace_id = p_workspace_id
      and m.direction = 'outbound'
      and m.delivery_status <> 'failed'
      and m.created_at >= (select starts_at from period)
  )
  select jsonb_build_object(
    'conversations', (select count(distinct (thread_id, (created_at at time zone 'UTC')::date)) from sent where automated),
    'thread_counted', exists (
      select 1 from sent
      where automated and thread_id = p_thread_id
        and (created_at at time zone 'UTC')::date = (now() at time zone 'UTC')::date
    ),
    'sms_segments', (
      select coalesce(sum(
        case
          when content ~ '[^\x01-\x7E£¥èéùìòÇØøÅåÄäÖöÑñÜüàß¡¿§ÆæÉ€]' or content ~ '`'
            then case when length(content) <= 70 then 1 else ceil(length(content) / 67.0) end
          else case when length(content) <= 160 then 1 else ceil(length(content) / 153.0) end
        end
      ), 0)::integer
      from sent where channel = 'sms'
    )
  );
$$;

revoke all on function public.workspace_plan_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.workspace_plan_usage(uuid, uuid) to service_role;

-- The plan is now sold as 200 AI conversations and 500 text segments. The old count of single
-- messages stays only as a high safety stop, so it can never cut a customer off early.
update public.workspace_subscriptions
set monthly_message_limit = 5000, updated_at = now()
where plan_id = 'growth' and provenance = 'stripe' and monthly_message_limit = 1000;

notify pgrst, 'reload schema';
