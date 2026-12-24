-- Background jobs: the database calls the app every minute, so scheduled workflows and
-- campaigns run and unanswered bot messages are retried without anyone being logged in.
-- The shared token is generated here and stays in Vault. Nobody needs to copy it.
-- Until the Vault secret j10_app_url holds the site address, nothing is called.

create extension if not exists pg_net with schema extensions;

do $$
begin
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron is not available here: %', sqlerrm;
end $$;

do $$
begin
  if to_regclass('vault.secrets') is null then
    raise notice 'Vault is not available here; background jobs stay off.';
  elsif not exists (select 1 from vault.secrets where name = 'j10_worker_token') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'j10_worker_token'
    );
  end if;
end $$;

create or replace function public.verify_worker_token(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_expected text;
begin
  if to_regclass('vault.decrypted_secrets') is null then
    return false;
  end if;
  select decrypted_secret into v_expected
  from vault.decrypted_secrets where name = 'j10_worker_token';
  return coalesce(length(v_expected) >= 32 and v_expected = p_token, false);
end;
$$;

create or replace function public.invoke_j10_worker(p_path text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_token text;
  v_request_id bigint;
begin
  if p_path not in (
    '/api/workers/telegram-ai', '/api/workers/whatsapp-ai',
    '/api/workers/dlq-sweeper', '/api/automations/scheduler'
  ) then
    raise exception 'Unknown worker.';
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'j10_app_url';
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'j10_worker_token';
  if coalesce(v_url, '') = '' or coalesce(v_token, '') = '' then
    return null;
  end if;

  select net.http_post(
    url := rtrim(v_url, '/') || p_path,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_token
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  ) into v_request_id;
  return v_request_id;
end;
$$;

revoke all on function public.verify_worker_token(text) from public, anon, authenticated;
revoke all on function public.invoke_j10_worker(text) from public, anon, authenticated;
grant execute on function public.verify_worker_token(text) to service_role;
grant execute on function public.invoke_j10_worker(text) to service_role;

do $$
begin
  if to_regclass('cron.job') is null or to_regclass('vault.secrets') is null then
    return;
  end if;
  -- Scheduling an existing name replaces that job.
  perform cron.schedule('telegram-ai-worker-reconciliation', '* * * * *',
    $job$select public.invoke_j10_worker('/api/workers/telegram-ai')$job$);
  perform cron.schedule('whatsapp-ai-worker-reconciliation', '* * * * *',
    $job$select public.invoke_j10_worker('/api/workers/whatsapp-ai')$job$);
  perform cron.schedule('j10-automation-scheduler', '* * * * *',
    $job$select public.invoke_j10_worker('/api/automations/scheduler')$job$);
  perform cron.schedule('j10-dead-letter-sweeper', '*/5 * * * *',
    $job$select public.invoke_j10_worker('/api/workers/dlq-sweeper')$job$);
end $$;

notify pgrst, 'reload schema';
