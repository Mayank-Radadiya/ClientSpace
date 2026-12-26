-- Apply after Drizzle 0022 and the Phase 12 policies.
BEGIN;

CREATE OR REPLACE FUNCTION public.phase4_org_role(target_org_id uuid)
RETURNS public.org_role
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT membership.role
  FROM public.org_memberships AS membership
  WHERE membership.org_id = target_org_id
    AND membership.org_id::text = current_setting('app.current_org_id', true)
    AND membership.user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.phase4_is_active_client(target_org_id uuid, target_client_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT public.phase4_org_role(target_org_id) = 'client' AND EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.org_id = target_org_id AND client.id = target_client_id
      AND client.user_id = auth.uid() AND client.status = 'active'
  );
$$;

-- The caller's project policies still apply when checking a link's target.
CREATE OR REPLACE FUNCTION public.phase4_share_target_org(target_type public.share_entity_type, target_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT CASE target_type
    WHEN 'project' THEN (
      SELECT project.org_id FROM public.projects AS project WHERE project.id = target_id
    )
    WHEN 'asset' THEN (
      SELECT asset.org_id
      FROM public.assets AS asset
      JOIN public.projects AS project ON project.id = asset.project_id AND project.org_id = asset.org_id
      WHERE asset.id = target_id
    )
    WHEN 'file_group' THEN (
      SELECT folder.org_id
      FROM public.folders AS folder
      JOIN public.projects AS project ON project.id = folder.project_id AND project.org_id = folder.org_id
      WHERE folder.id = target_id
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.phase4_org_role(uuid),
  public.phase4_is_active_client(uuid, uuid),
  public.phase4_share_target_org(public.share_entity_type, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.phase4_org_role(uuid),
  public.phase4_is_active_client(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.phase4_share_target_org(public.share_entity_type, uuid)
  TO authenticated, service_role;

-- The earlier policy exposed linked projects and project-less events to clients.
DROP POLICY IF EXISTS "Activity log visibility" ON public.activity_logs;
DROP POLICY IF EXISTS "Team reads activity logs" ON public.activity_logs;
CREATE POLICY "Team reads activity logs"
ON public.activity_logs FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = activity_logs.org_id
      AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
  AND (project_id IS NULL OR EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = activity_logs.project_id AND project.org_id = activity_logs.org_id
  ))
);

-- Resolve ownership before installing the guards. Preserve unresolved legacy
-- references for maintenance without making them visible to authenticated users.
DROP TRIGGER IF EXISTS phase4_immutable_org ON public.share_links;
DROP TRIGGER IF EXISTS phase4_validate_share_write ON public.share_links;
DROP TRIGGER IF EXISTS phase4_immutable_org ON public.csat_responses;
DROP TRIGGER IF EXISTS phase4_immutable_csat_response ON public.csat_responses;

WITH resolved AS (
  SELECT id, public.phase4_share_target_org(entity_type, entity_id) AS org_id
  FROM public.share_links WHERE org_id IS NULL
)
UPDATE public.share_links AS link SET org_id = resolved.org_id
FROM resolved
WHERE link.id = resolved.id AND resolved.org_id IS NOT NULL;

UPDATE public.csat_responses AS response SET org_id = project.org_id
FROM public.projects AS project
JOIN public.clients AS client ON client.id = project.client_id AND client.org_id = project.org_id
WHERE response.org_id IS NULL AND response.project_id = project.id AND response.client_id = client.id;

CREATE OR REPLACE FUNCTION public.phase4_guard_org_change()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'Organization cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- A user can leave an organization without breaking records they created. Check
-- membership when assigning an actor; keep the users FK for historical attribution.
CREATE OR REPLACE FUNCTION public.phase4_guard_actor()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor_id uuid := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  allowed_roles public.org_role[] := TG_ARGV[1]::public.org_role[];
BEGIN
  IF TG_OP = 'UPDATE' AND actor_id IS NOT DISTINCT FROM (to_jsonb(OLD) ->> TG_ARGV[0])::uuid THEN
    RETURN NEW;
  END IF;

  IF actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = NEW.org_id AND membership.user_id = actor_id
      AND membership.role = ANY(allowed_roles)
  ) THEN
    RAISE EXCEPTION 'Actor must belong to the organization' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase4_guard_share_write()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.org_id IS NULL OR NEW.org_id IS DISTINCT FROM public.phase4_share_target_org(NEW.entity_type, NEW.entity_id) THEN
    RAISE EXCEPTION 'Share target must belong to the organization' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase4_guard_csat_insert()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.org_id IS NULL THEN
    RAISE EXCEPTION 'Survey response requires an organization' USING ERRCODE = '23502';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.phase4_reject_csat_update()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Survey responses cannot be updated' USING ERRCODE = '42501';
END;
$$;

-- Service writes bypass row policies, so verify the stored sender label and
-- the client's thread association at the write boundary as well.
CREATE OR REPLACE FUNCTION public.phase4_guard_message_sender()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = NEW.org_id AND membership.user_id = NEW.sender_id
      AND (
        (NEW.sender_role = 'team' AND membership.role IN ('owner', 'admin', 'member'))
        OR (NEW.sender_role = 'client' AND membership.role = 'client' AND EXISTS (
          SELECT 1 FROM public.message_threads AS thread
          JOIN public.clients AS client ON client.org_id = thread.org_id AND client.id = thread.client_id
          WHERE thread.org_id = NEW.org_id AND thread.id = NEW.thread_id
            AND client.user_id = NEW.sender_id AND client.status = 'active'
        ))
      )
  ) THEN
    RAISE EXCEPTION 'Sender must match the thread audience and sender role' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- Client completion cannot alter the checklist definition or undo a completion.
CREATE OR REPLACE FUNCTION public.phase4_guard_checklist_completion()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated'
    AND public.phase4_org_role(OLD.org_id) = 'client'
  THEN
    IF OLD.status <> 'pending' OR NEW.status <> 'completed'
      OR NEW.completed_at IS NULL OR NEW.completed_by IS DISTINCT FROM auth.uid()
      OR (to_jsonb(NEW) - ARRAY['status', 'completed_at', 'completed_by'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'completed_at', 'completed_by'])
    THEN
      RAISE EXCEPTION 'Clients can only complete their own pending checklist items' USING ERRCODE = '42501';
    END IF;
    NEW.completed_at := statement_timestamp();
    NEW.updated_at := NEW.completed_at;
  END IF;
  RETURN NEW;
END;
$$;

-- Both audiences can post. Update the inbox order in the same transaction as the
-- insert so a client never needs permission to edit the thread header.
CREATE OR REPLACE FUNCTION public.phase4_bump_message_thread()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.message_threads AS thread
  SET last_message_at = greatest(thread.last_message_at, NEW.created_at),
      updated_at = greatest(thread.updated_at, NEW.created_at)
  WHERE thread.org_id = NEW.org_id AND thread.id = NEW.thread_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.phase4_guard_org_change(), public.phase4_guard_actor(),
  public.phase4_guard_share_write(), public.phase4_guard_csat_insert(),
  public.phase4_reject_csat_update(),
  public.phase4_guard_message_sender(), public.phase4_guard_checklist_completion(),
  public.phase4_bump_message_thread()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER phase4_validate_share_write
BEFORE INSERT OR UPDATE OF org_id, entity_id, entity_type ON public.share_links
FOR EACH ROW EXECUTE FUNCTION public.phase4_guard_share_write();

DROP TRIGGER IF EXISTS phase4_validate_csat_insert ON public.csat_responses;
CREATE TRIGGER phase4_validate_csat_insert BEFORE INSERT ON public.csat_responses
FOR EACH ROW EXECUTE FUNCTION public.phase4_guard_csat_insert();

CREATE TRIGGER phase4_immutable_csat_response BEFORE UPDATE ON public.csat_responses
FOR EACH ROW EXECUTE FUNCTION public.phase4_reject_csat_update();

DROP TRIGGER IF EXISTS phase4_check_client_completion ON public.onboarding_checklist_items;
CREATE TRIGGER phase4_check_client_completion BEFORE UPDATE ON public.onboarding_checklist_items
FOR EACH ROW EXECUTE FUNCTION public.phase4_guard_checklist_completion();

DROP TRIGGER IF EXISTS phase4_bump_message_thread ON public.messages;
CREATE TRIGGER phase4_bump_message_thread AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.phase4_bump_message_thread();

DROP TRIGGER IF EXISTS phase4_validate_message_sender ON public.messages;
CREATE TRIGGER phase4_validate_message_sender BEFORE INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.phase4_guard_message_sender();

DO $$
DECLARE
  target text;
  actor record;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'message_threads', 'messages', 'message_read_states', 'time_entries',
    'recurring_invoice_schedules', 'invoice_reminder_logs', 'share_links',
    'csat_responses', 'contract_templates', 'contract_clauses', 'project_templates',
    'onboarding_checklist_items', 'status_digests', 'webhook_subscriptions', 'webhook_deliveries'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('DROP TRIGGER IF EXISTS phase4_immutable_org ON public.%I', target);
    EXECUTE format(
      'CREATE TRIGGER phase4_immutable_org BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase4_guard_org_change()',
      target
    );
  END LOOP;

  FOR actor IN SELECT * FROM (VALUES
    ('message_threads', 'created_by', '{owner,admin,member,client}'),
    ('message_read_states', 'user_id', '{owner,admin,member,client}'),
    ('time_entries', 'user_id', '{owner,admin,member}'),
    ('recurring_invoice_schedules', 'created_by', '{owner,admin}'),
    ('share_links', 'created_by', '{owner,admin,member}'),
    ('contract_templates', 'created_by', '{owner,admin}'),
    ('contract_clauses', 'created_by', '{owner,admin}'),
    ('project_templates', 'created_by', '{owner,admin}'),
    ('onboarding_checklist_items', 'completed_by', '{owner,admin,member,client}'),
    ('status_digests', 'created_by', '{owner,admin,member}'),
    ('webhook_subscriptions', 'created_by', '{owner,admin}')
  ) AS checks(table_name, column_name, roles)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS phase4_actor_membership ON public.%I', actor.table_name);
    EXECUTE format(
      'CREATE TRIGGER phase4_actor_membership BEFORE INSERT OR UPDATE OF %I ON public.%I
        FOR EACH ROW EXECUTE FUNCTION public.phase4_guard_actor(%L, %L)',
      actor.column_name, actor.table_name, actor.column_name, actor.roles
    );
  END LOOP;
END;
$$;

-- Supabase default grants may include TRUNCATE and unfiltered column access.
REVOKE ALL ON TABLE public.message_threads, public.messages, public.message_read_states,
  public.time_entries, public.recurring_invoice_schedules, public.invoice_reminder_logs,
  public.share_links, public.csat_responses, public.contract_templates, public.contract_clauses,
  public.project_templates, public.onboarding_checklist_items, public.status_digests,
  public.webhook_subscriptions, public.webhook_deliveries
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE SELECT (token, token_hash, password_hash) ON public.share_links FROM PUBLIC, anon, authenticated;
REVOKE SELECT (signing_secret_ciphertext) ON public.webhook_subscriptions FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.message_read_states,
  public.time_entries, public.recurring_invoice_schedules, public.contract_templates, public.contract_clauses,
  public.project_templates, public.onboarding_checklist_items, public.status_digests,
  public.share_links, public.webhook_subscriptions, public.webhook_deliveries TO service_role;
GRANT SELECT, INSERT ON TABLE public.messages, public.invoice_reminder_logs, public.csat_responses TO service_role;
-- The project deletion guard uses FOR UPDATE OF csat_responses. PostgreSQL
-- requires an UPDATE privilege for row locks, and the trigger rejects writes.
GRANT UPDATE (id) ON public.csat_responses TO service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.message_threads TO service_role;
GRANT UPDATE (subject, last_message_at, updated_at) ON public.message_threads TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.time_entries,
  public.onboarding_checklist_items TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.contract_templates, public.contract_clauses,
  public.project_templates, public.status_digests, public.recurring_invoice_schedules TO authenticated;
GRANT UPDATE (client_id, project_id, title, currency, cadence, interval_count, next_run_at,
  due_days, tax_rate_bp, notes, line_items_json, active, auto_send, updated_at)
  ON public.recurring_invoice_schedules TO authenticated;
GRANT UPDATE (name, description, body_html, variables_json, updated_at)
  ON public.contract_templates TO authenticated;
GRANT UPDATE (title, category, body_html, updated_at)
  ON public.contract_clauses TO authenticated;
GRANT UPDATE (name, description, milestones_json, folders_json, checklist_json, updated_at)
  ON public.project_templates TO authenticated;
GRANT UPDATE (summary_markdown, change_orders_json, status, sent_at, updated_at)
  ON public.status_digests TO authenticated;

GRANT SELECT ON TABLE public.message_threads, public.messages, public.message_read_states,
  public.invoice_reminder_logs, public.webhook_deliveries TO authenticated;
GRANT INSERT (org_id, client_id, project_id, subject, created_by)
  ON public.message_threads TO authenticated;
GRANT UPDATE (subject, last_message_at, updated_at) ON public.message_threads TO authenticated;
GRANT INSERT (org_id, thread_id, sender_id, sender_role, body) ON public.messages TO authenticated;
GRANT INSERT (org_id, thread_id, user_id, last_read_at) ON public.message_read_states TO authenticated;
GRANT UPDATE (last_read_at) ON public.message_read_states TO authenticated;

-- Explicit projections and RETURNING lists are required for these tables.
GRANT SELECT (id, org_id, entity_type, entity_id, scope, expires_at, revoked_at,
  view_count, max_views, created_by, created_at) ON public.share_links TO authenticated;
GRANT INSERT (org_id, entity_type, entity_id, token, token_hash, password_hash,
  scope, expires_at, max_views, created_by) ON public.share_links TO authenticated;
GRANT UPDATE (password_hash, scope, expires_at, revoked_at, max_views) ON public.share_links TO authenticated;
GRANT DELETE ON TABLE public.share_links TO authenticated;
GRANT SELECT (id, org_id, project_id, client_id, score, feedback, comment, submitted_at, created_at)
  ON public.csat_responses TO authenticated;
GRANT SELECT (id, org_id, url, description, events_json, secret_prefix, active, created_by, created_at, updated_at)
  ON public.webhook_subscriptions TO authenticated;
GRANT INSERT (org_id, url, description, events_json, signing_secret_ciphertext, secret_prefix, active, created_by)
  ON public.webhook_subscriptions TO authenticated;
GRANT UPDATE (url, description, events_json, active, updated_at) ON public.webhook_subscriptions TO authenticated;
GRANT DELETE ON TABLE public.webhook_subscriptions TO authenticated;

DROP POLICY IF EXISTS "Participant reads thread" ON public.message_threads;
CREATE POLICY "Participant reads thread"
ON public.message_threads FOR SELECT TO authenticated
USING (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
  OR public.phase4_is_active_client(org_id, client_id)
);

DROP POLICY IF EXISTS "Participant creates own thread" ON public.message_threads;
CREATE POLICY "Participant creates own thread"
ON public.message_threads FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid()
  AND (
    public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
    OR public.phase4_is_active_client(org_id, client_id)
  )
);

DROP POLICY IF EXISTS "Team edits thread headers" ON public.message_threads;
CREATE POLICY "Team edits thread headers"
ON public.message_threads FOR UPDATE TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'));

DROP POLICY IF EXISTS "Participant reads messages" ON public.messages;
CREATE POLICY "Participant reads messages"
ON public.messages FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.message_threads AS thread
  WHERE thread.org_id = messages.org_id AND thread.id = messages.thread_id
));

DROP POLICY IF EXISTS "Participant sends as own role" ON public.messages;
CREATE POLICY "Participant sends as own role"
ON public.messages FOR INSERT TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND (
    (sender_role = 'team' AND public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'))
    OR (sender_role = 'client' AND public.phase4_org_role(org_id) = 'client')
  )
  AND EXISTS (
    SELECT 1 FROM public.message_threads AS thread
    WHERE thread.org_id = messages.org_id AND thread.id = messages.thread_id
  )
);

DROP POLICY IF EXISTS "Participant manages own read state" ON public.message_read_states;
CREATE POLICY "Participant manages own read state"
ON public.message_read_states FOR ALL TO authenticated
USING (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.message_threads AS thread
    WHERE thread.org_id = message_read_states.org_id AND thread.id = message_read_states.thread_id
  )
);

DROP POLICY IF EXISTS "Admins manage time entries" ON public.time_entries;
CREATE POLICY "Admins manage time entries"
ON public.time_entries FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Members manage own unbilled time on assigned projects" ON public.time_entries;
CREATE POLICY "Members manage own unbilled time on assigned projects"
ON public.time_entries FOR ALL TO authenticated
USING (
  public.phase4_org_role(org_id) = 'member' AND user_id = auth.uid() AND billed_invoice_id IS NULL
  AND EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.org_id = time_entries.org_id AND project.id = time_entries.project_id
  )
);

DROP POLICY IF EXISTS "Admins manage schedules" ON public.recurring_invoice_schedules;
CREATE POLICY "Admins manage schedules"
ON public.recurring_invoice_schedules FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Admins create schedules as themselves" ON public.recurring_invoice_schedules;
CREATE POLICY "Admins create schedules as themselves"
ON public.recurring_invoice_schedules AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Admins read reminder logs" ON public.invoice_reminder_logs;
CREATE POLICY "Admins read reminder logs"
ON public.invoice_reminder_logs FOR SELECT TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Users can view own share links" ON public.share_links;
DROP POLICY IF EXISTS "Users can create share links" ON public.share_links;
DROP POLICY IF EXISTS "Team reads share links" ON public.share_links;
CREATE POLICY "Team reads share links"
ON public.share_links FOR SELECT TO authenticated
USING (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
  AND org_id = public.phase4_share_target_org(entity_type, entity_id)
);

DROP POLICY IF EXISTS "Team creates own share links" ON public.share_links;
CREATE POLICY "Team creates own share links"
ON public.share_links FOR INSERT TO authenticated
WITH CHECK (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member') AND created_by = auth.uid()
  AND token_hash IS NOT NULL AND org_id = public.phase4_share_target_org(entity_type, entity_id)
);

DROP POLICY IF EXISTS "Team updates share links" ON public.share_links;
CREATE POLICY "Team updates share links"
ON public.share_links FOR UPDATE TO authenticated
USING (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
  AND org_id = public.phase4_share_target_org(entity_type, entity_id)
);

DROP POLICY IF EXISTS "Team deletes share links" ON public.share_links;
CREATE POLICY "Team deletes share links"
ON public.share_links FOR DELETE TO authenticated
USING (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
  AND org_id = public.phase4_share_target_org(entity_type, entity_id)
);

DROP POLICY IF EXISTS "Project access dictates csat responses" ON public.csat_responses;
DROP POLICY IF EXISTS "Team reads survey responses" ON public.csat_responses;
CREATE POLICY "Team reads survey responses"
ON public.csat_responses FOR SELECT TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'));

DROP POLICY IF EXISTS "Team reads contract templates" ON public.contract_templates;
CREATE POLICY "Team reads contract templates"
ON public.contract_templates FOR SELECT TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'));

DROP POLICY IF EXISTS "Admins manage contract templates" ON public.contract_templates;
CREATE POLICY "Admins manage contract templates"
ON public.contract_templates FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Admins create templates as themselves" ON public.contract_templates;
CREATE POLICY "Admins create templates as themselves"
ON public.contract_templates AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Team reads clauses" ON public.contract_clauses;
CREATE POLICY "Team reads clauses"
ON public.contract_clauses FOR SELECT TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'));

DROP POLICY IF EXISTS "Admins manage clauses" ON public.contract_clauses;
CREATE POLICY "Admins manage clauses"
ON public.contract_clauses FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Admins create clauses as themselves" ON public.contract_clauses;
CREATE POLICY "Admins create clauses as themselves"
ON public.contract_clauses AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Team reads project templates" ON public.project_templates;
CREATE POLICY "Team reads project templates"
ON public.project_templates FOR SELECT TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'));

DROP POLICY IF EXISTS "Admins manage project templates" ON public.project_templates;
CREATE POLICY "Admins manage project templates"
ON public.project_templates FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Admins create project templates as themselves" ON public.project_templates;
CREATE POLICY "Admins create project templates as themselves"
ON public.project_templates AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Team manages checklists" ON public.onboarding_checklist_items;
CREATE POLICY "Team manages checklists"
ON public.onboarding_checklist_items FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member'));

DROP POLICY IF EXISTS "Clients read own checklist" ON public.onboarding_checklist_items;
CREATE POLICY "Clients read own checklist"
ON public.onboarding_checklist_items FOR SELECT TO authenticated
USING (public.phase4_is_active_client(org_id, client_id));

DROP POLICY IF EXISTS "Clients complete own checklist" ON public.onboarding_checklist_items;
CREATE POLICY "Clients complete own checklist"
ON public.onboarding_checklist_items FOR UPDATE TO authenticated
USING (public.phase4_is_active_client(org_id, client_id))
WITH CHECK (public.phase4_is_active_client(org_id, client_id) AND status = 'completed' AND completed_by = auth.uid());

DROP POLICY IF EXISTS "Team and clients read allowed digests" ON public.status_digests;
CREATE POLICY "Team and clients read allowed digests"
ON public.status_digests FOR SELECT TO authenticated
USING (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
  OR (status = 'sent' AND public.phase4_is_active_client(org_id, client_id))
);

DROP POLICY IF EXISTS "Team creates own digest drafts" ON public.status_digests;
CREATE POLICY "Team creates own digest drafts"
ON public.status_digests FOR INSERT TO authenticated
WITH CHECK (
  public.phase4_org_role(org_id) IN ('owner', 'admin', 'member')
  AND created_by = auth.uid() AND status = 'draft'
);

DROP POLICY IF EXISTS "Team revises digest drafts" ON public.status_digests;
CREATE POLICY "Team revises digest drafts"
ON public.status_digests FOR UPDATE TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member') AND status = 'draft');

DROP POLICY IF EXISTS "Team deletes digest drafts" ON public.status_digests;
CREATE POLICY "Team deletes digest drafts"
ON public.status_digests FOR DELETE TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin', 'member') AND status = 'draft');

DROP POLICY IF EXISTS "Admins manage webhook subscriptions" ON public.webhook_subscriptions;
CREATE POLICY "Admins manage webhook subscriptions"
ON public.webhook_subscriptions FOR ALL TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS "Admins create webhook subscriptions as themselves" ON public.webhook_subscriptions;
CREATE POLICY "Admins create webhook subscriptions as themselves"
ON public.webhook_subscriptions AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Admins read webhook deliveries" ON public.webhook_deliveries;
CREATE POLICY "Admins read webhook deliveries"
ON public.webhook_deliveries FOR SELECT TO authenticated
USING (public.phase4_org_role(org_id) IN ('owner', 'admin'));

COMMIT;
