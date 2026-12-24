-- AI Employees, AI Tasks, Workflows and Activity read and write these columns,
-- but no migration ever created them, so those services returned errors.
-- Additive only: safe to run more than once, and no existing data is changed.

alter table public.activity_logs
  add column if not exists entity_type text,
  add column if not exists entity_id text,
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.employees
  add column if not exists department text not null default 'General',
  add column if not exists status text not null default 'Paused',
  add column if not exists model text,
  add column if not exists avatar text,
  add column if not exists tasks_completed integer not null default 0,
  add column if not exists revenue_generated numeric(14, 2) not null default 0,
  add column if not exists last_active text;

alter table public.ai_tasks
  add column if not exists employee_id uuid references public.employees(id) on delete set null,
  add column if not exists employee_name text,
  add column if not exists task_type text not null default 'general',
  add column if not exists instructions text,
  add column if not exists input_text text,
  add column if not exists result_text text,
  add column if not exists error_message text,
  add column if not exists execution_mode text,
  add column if not exists api_called boolean not null default false,
  add column if not exists target_model text,
  add column if not exists display_model text,
  add column if not exists estimated_cost_usd numeric(12, 6) not null default 0,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.automations
  add column if not exists description text,
  add column if not exists last_run_at timestamptz,
  add column if not exists next_run_at timestamptz,
  add column if not exists total_executions integer not null default 0,
  add column if not exists successful_executions integer not null default 0,
  add column if not exists failed_executions integer not null default 0,
  add column if not exists awaiting_approval_executions integer not null default 0;

alter table public.automation_steps
  add column if not exists updated_at timestamptz not null default now();

alter table public.automation_run_steps
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approval_note text,
  add column if not exists approved_at timestamptz;

create index if not exists activity_logs_workspace_created_idx on public.activity_logs (workspace_id, created_at desc);
create index if not exists ai_tasks_workspace_created_idx on public.ai_tasks (workspace_id, created_at desc);
create index if not exists ai_tasks_employee_idx on public.ai_tasks (employee_id);
create index if not exists employees_workspace_idx on public.employees (workspace_id);
create index if not exists automations_due_idx on public.automations (next_run_at) where status = 'active';

-- Values the app writes that the database refused.

-- The Business plan is on sale, but could not be activated after payment.
alter table public.workspace_subscriptions drop constraint if exists workspace_subscriptions_plan_id_check;
alter table public.workspace_subscriptions add constraint workspace_subscriptions_plan_id_check
  check (plan_id in ('founders3', 'starter', 'growth', 'business', 'enterprise', 'none'));
alter table public.workspaces drop constraint if exists workspaces_plan_check;
alter table public.workspaces add constraint workspaces_plan_check
  check (plan in ('starter', 'growth', 'business', 'enterprise'));

-- Refunds, disputes and subscription invoices (which have no checkout) were not recorded.
alter table public.payment_checkouts drop constraint if exists payment_checkouts_status_check;
alter table public.payment_checkouts add constraint payment_checkouts_status_check
  check (status in ('pending', 'paid', 'expired', 'failed', 'cancelled', 'refunded', 'disputed'));
alter table public.payment_ledger alter column checkout_id drop not null;
alter table public.payment_ledger drop constraint if exists payment_ledger_status_check;
alter table public.payment_ledger add constraint payment_ledger_status_check
  check (status in ('succeeded', 'failed', 'refunded', 'pending', 'disputed'));

-- Approvals are single-use, so an approved action must be able to become consumed.
alter table public.ai_agent_approval_gates drop constraint if exists ai_agent_approval_gates_status_check;
alter table public.ai_agent_approval_gates add constraint ai_agent_approval_gates_status_check
  check (status in ('pending', 'approved', 'rejected', 'expired', 'consumed'));

alter table public.omnichannel_dispatch_logs drop constraint if exists omnichannel_dispatch_logs_channel_check;
alter table public.omnichannel_dispatch_logs add constraint omnichannel_dispatch_logs_channel_check
  check (channel in ('whatsapp', 'whatsapp_group', 'sms', 'email', 'instagram', 'messenger', 'webchat', 'website', 'crm', 'telegram'));

alter table public.integrations drop constraint if exists integrations_provider_check;
alter table public.integrations add constraint integrations_provider_check check (provider in (
  'acuity-scheduling', 'airtable', 'amazon-seller', 'anthropic', 'asana', 'calendar', 'calendly', 'clickup', 
  'crm', 'discord', 'dropbox', 'ebay', 'email', 'etsy', 'gemini', 'generic-webhook', 'github', 'gmail', 
  'google-ads', 'google-business', 'google-calendar', 'google-drive', 'google-sheets', 'higgsfield', 
  'housecall-pro', 'hubspot', 'hugging-face', 'instagram-business', 'jobber', 'jotform', 'kling', 'linkedin', 
  'mailchimp', 'make', 'marketing', 'messenger', 'meta-business', 'meta-lead-ads', 'microsoft-teams', 
  'mindbody', 'monday', 'n8n', 'notifications', 'notion', 'onedrive', 'openai', 'outlook-calendar', 
  'outlook-mail', 'paypal', 'pika', 'pipedrive', 'quickbooks', 'runway', 'salesforce', 'shopify', 'slack', 
  'square', 'stripe', 'telegram', 'telnyx', 'tiktok', 'tiktok-shop', 'trello', 'twilio', 'typeform', 'webhook', 
  'whatsapp', 'whatsapp-business', 'woocommerce', 'wordpress', 'x', 'xero', 'youtube', 'zapier', 'zoom'
));

-- Integration history belongs to the workspace that owns the connection.
create or replace function public.set_workspace_from_integration()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id is null then
    select i.workspace_id into new.workspace_id
    from public.integrations i
    where i.id = new.integration_id;
  end if;
  return new;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'integration_action_executions', 'integration_operation_logs', 'integration_provider_subscriptions'
  ]
  loop
    execute format('drop trigger if exists set_workspace_from_integration on public.%I', v_table);
    execute format(
      'create trigger set_workspace_from_integration before insert on public.%I
       for each row execute function public.set_workspace_from_integration()', v_table);
  end loop;
end $$;

-- Workflow steps belong to the workspace that owns the workflow.
create or replace function public.set_workspace_from_automation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id is null then
    select a.workspace_id into new.workspace_id
    from public.automations a
    where a.id = new.automation_id;
  end if;
  return new;
end;
$$;

drop trigger if exists set_workspace_from_automation on public.automation_steps;
create trigger set_workspace_from_automation before insert on public.automation_steps
  for each row execute function public.set_workspace_from_automation();
drop trigger if exists set_workspace_from_automation on public.automation_versions;
create trigger set_workspace_from_automation before insert on public.automation_versions
  for each row execute function public.set_workspace_from_automation();

-- A finished run has no current step.
alter table public.automation_runs alter column current_step_order drop not null;

-- Published workflow steps belong to the workspace, so teammates can run them.
alter table public.automation_version_steps
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.automation_version_steps disable trigger user;
update public.automation_version_steps s
set workspace_id = a.workspace_id
from public.automations a
where a.id = s.automation_id and s.workspace_id is null;
alter table public.automation_version_steps enable trigger user;

drop trigger if exists set_workspace_from_automation on public.automation_version_steps;
create trigger set_workspace_from_automation before insert on public.automation_version_steps
  for each row execute function public.set_workspace_from_automation();

drop policy if exists automation_version_steps_member_select on public.automation_version_steps;
create policy automation_version_steps_member_select on public.automation_version_steps
  for select to authenticated using (public.is_workspace_member(workspace_id));

notify pgrst, 'reload schema';
