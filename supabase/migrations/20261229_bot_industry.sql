-- The type of business a bot works for. It selects the industry pack in lib/industries/packs.ts.
alter table public.bot_configurations
  add column if not exists industry text not null default 'general';

notify pgrst, 'reload schema';
