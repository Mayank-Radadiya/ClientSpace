-- Apply after the Drizzle migrations and the base / supplemental Supabase policies.
BEGIN;

-- Service-only lock: auth_events
-- Audit events are append-only for service callers. Table owners retain maintenance access.
ALTER TABLE public.auth_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.auth_events TO service_role;

-- Service-only lock: bounced_emails
ALTER TABLE public.bounced_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bounced_emails FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.bounced_emails TO service_role;

-- Service-only lock: stripe_webhook_events
ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.stripe_webhook_events TO service_role;

-- Restrict grants to operations used through RLS. Table-level grants such as
-- TRUNCATE are outside row policy enforcement.
REVOKE ALL ON TABLE public.client_notes, public.contacts, public.notification_preferences,
  public.project_notes, public.project_health, public.plan_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_notes, public.contacts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_preferences, public.project_notes TO authenticated;
GRANT SELECT ON TABLE public.project_health, public.plan_limits TO authenticated;

ALTER TABLE public.client_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active team manages client notes" ON public.client_notes;
CREATE POLICY "Active team manages client notes"
ON public.client_notes FOR ALL TO authenticated
USING (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
)
WITH CHECK (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
  AND EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = client_notes.client_id AND client.org_id = client_notes.org_id
  )
);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active members manage contacts" ON public.contacts;
CREATE POLICY "Active members manage contacts"
ON public.contacts FOR ALL TO authenticated
USING (
  contacts.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = contacts.org_id AND membership.user_id = auth.uid()
  )
)
WITH CHECK (
  contacts.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = contacts.org_id AND membership.user_id = auth.uid()
  )
  AND (
    contacts.client_id IS NULL OR EXISTS (
      SELECT 1 FROM public.clients AS client
      WHERE client.id = contacts.client_id AND client.org_id = contacts.org_id
    )
  )
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active members manage own notification preferences" ON public.notification_preferences;
CREATE POLICY "Active members manage own notification preferences"
ON public.notification_preferences FOR ALL TO authenticated
USING (
  notification_preferences.user_id = auth.uid()
  AND notification_preferences.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = notification_preferences.org_id AND membership.user_id = auth.uid()
  )
);

ALTER TABLE public.project_health ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active members read project health" ON public.project_health;
CREATE POLICY "Active members read project health"
ON public.project_health FOR SELECT TO authenticated
USING (
  project_health.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_health.org_id AND membership.user_id = auth.uid()
  )
);

ALTER TABLE public.project_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active team manages project notes" ON public.project_notes;
CREATE POLICY "Active team manages project notes"
ON public.project_notes FOR ALL TO authenticated
USING (
  project_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
)
WITH CHECK (
  project_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
  AND EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = project_notes.project_id AND project.org_id = project_notes.org_id
  )
);

ALTER TABLE public.plan_limits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users read plan limits" ON public.plan_limits;
CREATE POLICY "Authenticated users read plan limits"
ON public.plan_limits FOR SELECT TO authenticated
USING (true);

COMMIT;
