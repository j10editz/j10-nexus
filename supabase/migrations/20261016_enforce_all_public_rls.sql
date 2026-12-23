-- 1. Enable RLS on the 4 exposed public tables + any remaining public tables
ALTER TABLE IF EXISTS public.automation_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.automation_run_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subscription_events_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.crm_contacts_legacy_archive_tier0f ENABLE ROW LEVEL SECURITY;

-- 2. Workspace-scoped RLS policies for automation_steps
DROP POLICY IF EXISTS automation_steps_select_member ON public.automation_steps;
CREATE POLICY automation_steps_select_member ON public.automation_steps
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS automation_steps_manage_member ON public.automation_steps;
CREATE POLICY automation_steps_manage_member ON public.automation_steps
  FOR ALL TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['owner','admin','manager','agent']) OR public.is_platform_admin())
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['owner','admin','manager','agent']) OR public.is_platform_admin());

-- 3. Workspace-scoped RLS policies for automation_run_steps (via automations.workspace_id)
DROP POLICY IF EXISTS automation_run_steps_select_member ON public.automation_run_steps;
CREATE POLICY automation_run_steps_select_member ON public.automation_run_steps
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.automations a
      WHERE a.id = automation_run_steps.automation_id
        AND (public.is_workspace_member(a.workspace_id) OR public.is_platform_admin())
    )
  );

DROP POLICY IF EXISTS automation_run_steps_manage_member ON public.automation_run_steps;
CREATE POLICY automation_run_steps_manage_member ON public.automation_run_steps
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.automations a
      WHERE a.id = automation_run_steps.automation_id
        AND (public.has_workspace_role(a.workspace_id, ARRAY['owner','admin','manager','agent']) OR public.is_platform_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.automations a
      WHERE a.id = automation_run_steps.automation_id
        AND (public.has_workspace_role(a.workspace_id, ARRAY['owner','admin','manager','agent']) OR public.is_platform_admin())
    )
  );

-- 4. Workspace-scoped RLS policy for subscription_events_ledger
DROP POLICY IF EXISTS subscription_events_ledger_select_admin ON public.subscription_events_ledger;
CREATE POLICY subscription_events_ledger_select_admin ON public.subscription_events_ledger
  FOR SELECT TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['owner','admin']) OR public.is_platform_admin());

-- 5. Lock down legacy archive table to platform admins only
DROP POLICY IF EXISTS crm_contacts_legacy_archive_admin_only ON public.crm_contacts_legacy_archive_tier0f;
CREATE POLICY crm_contacts_legacy_archive_admin_only ON public.crm_contacts_legacy_archive_tier0f
  FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- 6. Revoke direct table privileges from anon across public schema
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- 7. Fix mutable search_path on automation version trigger functions
ALTER FUNCTION public.set_automation_version_updated_at() SET search_path = public;
ALTER FUNCTION public.prevent_automation_version_step_mutation() SET search_path = public;
ALTER FUNCTION public.prevent_published_automation_version_mutation() SET search_path = public;
