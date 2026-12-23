-- The app writes these, but the database refused them, so events were lost.

-- 1. Stripe webhook retries.
alter table public.webhook_events
  add column if not exists attempt_count integer not null default 1,
  add column if not exists prior_attempts jsonb not null default '[]'::jsonb;

-- 2. Leads from SMS, Instagram and Shopify.
alter table public.lead_intakes drop constraint if exists chk_lead_intakes_source;
alter table public.lead_intakes add constraint chk_lead_intakes_source check (source in (
  'website_form', 'widget_form', 'webchat', 'manual', 'whatsapp', 'telegram', 'twilio', 'instagram', 'shopify'
));

do $$
declare
  v_function regprocedure := 'public.record_lead_intake(uuid,text,text,text,text,text,text,text,text,jsonb,jsonb,text,jsonb)';
  v_definition text := pg_get_functiondef(v_function);
  v_edit text[];
begin
  if v_definition ~ '''shopify''' then
    return;
  end if;

  foreach v_edit slice 1 in array array[
    ['''manual'', ''whatsapp'', ''telegram'')', '''manual'', ''whatsapp'', ''telegram'', ''twilio'', ''instagram'', ''shopify'')'],
    ['p_source <> ''telegram''', 'p_source NOT IN (''telegram'', ''instagram'')'],
    ['(''website'', ''webchat'', ''whatsapp'', ''telegram'')', '(''website'', ''webchat'', ''whatsapp'', ''telegram'', ''sms'', ''instagram'')']
  ]
  loop
    if position(v_edit[1] in v_definition) = 0 then
      raise exception 'record_lead_intake has an unexpected definition: % not found', v_edit[1];
    end if;
    v_definition := replace(v_definition, v_edit[1], v_edit[2]);
  end loop;

  execute v_definition;
end $$;

-- 3. The credential vault never set workspace_id, which is required, so no
--    connection could save its encrypted credentials.
do $$
declare
  v_definition text := pg_get_functiondef('public.store_integration_credential_envelope'::regproc);
  v_patched text;
begin
  if v_definition ~ 'connection_record\.workspace_id' then
    return;
  end if;

  v_patched := regexp_replace(
    v_definition,
    '(insert into public\.integration_credentials \(\s*integration_id,)(.*?)(values \(\s*connection_record\.id,)',
    E'\\1\n    workspace_id,\\2\\3\n    connection_record.workspace_id,'
  );
  if v_patched = v_definition then
    raise exception 'store_integration_credential_envelope has an unexpected definition';
  end if;
  execute v_patched;
end $$;
