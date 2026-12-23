-- Close every public table and privileged function to logged-out callers.

-- 1. RLS on every public table, and no table access at all for anon.
do $$
declare
  v_table regclass;
begin
  for v_table in
    select oid from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity
  loop
    execute format('alter table %s enable row level security', v_table);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- 2. Templates were readable without logging in.
alter policy workspace_templates_select on public.workspace_templates to authenticated;
alter policy workspace_templates_modify on public.workspace_templates to authenticated;

-- 3. No SECURITY DEFINER function may be called without logging in.
do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select oid from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;

-- 4. These do no caller check of their own, so only the server may call them.
do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select oid from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in (
        'accept_workspace_invitation',
        'activate_founders3_enrollment_atomic',
        'record_founder_paid_cycle_atomic',
        'cleanup_expired_founders3_reservations',
        'acquire_telegram_worker_lock',
        'release_telegram_worker_lock',
        'claim_telegram_ai_jobs',
        'renew_telegram_ai_job_lease',
        'complete_telegram_ai_job',
        'claim_whatsapp_ai_jobs',
        'complete_whatsapp_ai_job',
        'fail_whatsapp_ai_job',
        'create_telegram_binding_token',
        'consume_telegram_binding_token',
        'consume_telegram_business_session',
        'ingest_telegram_update_transactional',
        'trigger_telegram_ai_worker_cron',
        'trigger_whatsapp_ai_worker_cron'
      )
  loop
    execute format('revoke execute on function %s from authenticated', v_function);
  end loop;
end $$;

-- 5. Checkout calls these as the signed-in user: require a role in that workspace.
create or replace function public.assert_workspace_admin_or_service(p_workspace_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
    and not public.has_workspace_role(p_workspace_id, array['owner', 'admin'])
    and not public.is_platform_admin()
  then
    raise exception 'Forbidden: workspace admin role required.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.assert_workspace_admin_or_service(uuid) from public, anon;
grant execute on function public.assert_workspace_admin_or_service(uuid) to authenticated, service_role;

do $$
declare
  v_function regprocedure;
  v_definition text;
begin
  foreach v_function in array array[
    'public.bind_founders3_checkout_session_atomic(uuid, uuid, text)'::regprocedure,
    'public.release_founders3_reservation_atomic(uuid, text)'::regprocedure
  ]
  loop
    v_definition := pg_get_functiondef(v_function);
    if v_definition !~ 'assert_workspace_admin_or_service' then
      execute regexp_replace(
        v_definition,
        '\mBEGIN\M',
        E'BEGIN\n  PERFORM public.assert_workspace_admin_or_service(p_workspace_id);'
      );
    end if;
  end loop;
end $$;

-- 6. PostgREST no longer sets request.jwt.claim.role, so the server was refused
--    its own encrypted credentials. auth.role() reads both forms.
do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select oid from pg_proc
    where pronamespace = 'public'::regnamespace and prokind = 'f'
      and prosrc ~ 'current_setting\(\s*''request\.jwt\.claim\.role'',\s*true\s*\)'
  loop
    execute regexp_replace(
      pg_get_functiondef(v_function),
      'current_setting\(\s*''request\.jwt\.claim\.role'',\s*true\s*\)',
      'auth.role()',
      'g'
    );
  end loop;
end $$;
