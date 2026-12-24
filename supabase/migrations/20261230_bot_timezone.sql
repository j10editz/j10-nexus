-- The bot needs the business's local time to understand "today", "tomorrow" and "are you open?".
alter table public.bot_configurations
  add column if not exists timezone text not null default '';

-- Businesses already chose a time zone at sign-up. UTC was only the form's starting value.
do $$
begin
  if to_regclass('public.workspace_outcome_onboarding') is not null then
    update public.bot_configurations b
    set timezone = trim(o.business_profile ->> 'timezone')
    from public.workspace_outcome_onboarding o
    where o.workspace_id = b.workspace_id
      and b.timezone = ''
      and coalesce(trim(o.business_profile ->> 'timezone'), '') not in ('', 'UTC');
  end if;
end $$;

notify pgrst, 'reload schema';
