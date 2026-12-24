-- Billing helpers are server-only, and only owners can change who owns a workspace.
begin;

revoke all on function public.activate_workspace_trial(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.settle_workspace_quota_atomic(uuid, text, integer, jsonb) from public, anon, authenticated;
revoke all on function public.release_workspace_quota_atomic(uuid, text, text) from public, anon, authenticated;
grant execute on function public.activate_workspace_trial(uuid, text, integer) to service_role;
grant execute on function public.settle_workspace_quota_atomic(uuid, text, integer, jsonb) to service_role;
grant execute on function public.release_workspace_quota_atomic(uuid, text, text) to service_role;

-- Runs as the caller on purpose: current_user is 'authenticated' only for
-- direct client writes, not for the server or for the vetted functions.
create or replace function public.guard_workspace_owner_membership()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_workspace_id uuid := case when tg_op = 'INSERT' then new.workspace_id else old.workspace_id end;
begin
  if current_user in ('authenticated', 'anon')
    and ((tg_op <> 'INSERT' and old.role = 'owner') or (tg_op <> 'DELETE' and new.role = 'owner'))
    and not public.has_workspace_role(v_workspace_id, array['owner'])
    and not exists (
      select 1 from public.workspaces w
      where w.id = v_workspace_id and w.owner_user_id = auth.uid()
    )
  then
    raise exception 'Only a workspace owner can change owner access' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_guard_workspace_owner_membership on public.workspace_memberships;
create trigger trg_guard_workspace_owner_membership
  before insert or update or delete on public.workspace_memberships
  for each row execute function public.guard_workspace_owner_membership();

create or replace function public.guard_workspace_owner_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon')
    and new.owner_user_id is distinct from old.owner_user_id
    and old.owner_user_id is distinct from auth.uid()
  then
    raise exception 'Only the workspace owner can transfer ownership' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_workspace_owner_change on public.workspaces;
create trigger trg_guard_workspace_owner_change
  before update of owner_user_id on public.workspaces
  for each row execute function public.guard_workspace_owner_change();

-- A deletion request must be possible: the last-owner rule blocked removing a
-- whole workspace. Only the server or the SQL editor may do it, because a paid
-- plan has to be canceled in Stripe first.
create or replace function public.check_last_active_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_active_owners_remaining int;
begin
  if tg_op = 'DELETE'
    and coalesce(auth.jwt() ->> 'role', '') not in ('authenticated', 'anon')
    and not exists (select 1 from public.workspaces where id = old.workspace_id)
  then
    return old;
  end if;

  if (tg_op = 'DELETE' and old.role = 'owner' and old.status = 'active') or
     (tg_op = 'UPDATE' and old.role = 'owner' and old.status = 'active' and (new.role != 'owner' or new.status != 'active')) then
    select count(*) into v_active_owners_remaining
    from public.workspace_memberships
    where workspace_id = old.workspace_id
      and role = 'owner'
      and status = 'active'
      and id != old.id;

    if v_active_owners_remaining < 1 then
      raise exception 'Cannot demote or remove the last active owner. Transfer ownership to another active member first.';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

commit;

notify pgrst, 'reload schema';
