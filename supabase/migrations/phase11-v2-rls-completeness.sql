-- Apply after the Drizzle migrations and the base / supplemental Supabase policies.
BEGIN;

-- Invite membership is created by the server after validating the reservation.
-- The ownership lookup bypasses organization RLS to avoid recursive membership checks.
CREATE OR REPLACE FUNCTION public.is_organization_owner(target_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations AS organization
    WHERE organization.id = target_org_id AND organization.owner_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.is_organization_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_organization_owner(uuid) TO authenticated;

DROP POLICY IF EXISTS "Users can insert own membership" ON public.org_memberships;
DROP POLICY IF EXISTS "Team can insert memberships" ON public.org_memberships;
DROP POLICY IF EXISTS "Owners can bootstrap own membership" ON public.org_memberships;
CREATE POLICY "Owners can bootstrap own membership"
ON public.org_memberships FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND role = 'owner'
  AND public.is_organization_owner(org_id)
);

-- Only organization administrators can issue invitations to a client record.
DROP POLICY IF EXISTS "Team can create invitations" ON public.invitations;
DROP POLICY IF EXISTS "Organization admins can create invitations" ON public.invitations;
CREATE POLICY "Organization admins can create invitations"
ON public.invitations FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = invitations.org_id
      AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin')
  )
  AND (
    invitations.type <> 'client' OR EXISTS (
      SELECT 1 FROM public.clients AS client
      WHERE client.id = invitations.client_id
        AND client.org_id = invitations.org_id
        AND lower(client.email) = lower(invitations.email)
    )
  )
);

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
DROP POLICY IF EXISTS "Active team reads client notes" ON public.client_notes;
CREATE POLICY "Active team reads client notes"
ON public.client_notes FOR SELECT TO authenticated
USING (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
);

DROP POLICY IF EXISTS "Active team creates own client notes" ON public.client_notes;
CREATE POLICY "Active team creates own client notes"
ON public.client_notes FOR INSERT TO authenticated
WITH CHECK (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
  AND client_notes.author_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = client_notes.client_id AND client.org_id = client_notes.org_id
  )
);

DROP POLICY IF EXISTS "Authors and admins update client notes" ON public.client_notes;
CREATE POLICY "Authors and admins update client notes"
ON public.client_notes FOR UPDATE TO authenticated
USING (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (membership.role IN ('owner', 'admin') OR client_notes.author_id = auth.uid())
  )
)
WITH CHECK (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (membership.role IN ('owner', 'admin') OR client_notes.author_id = auth.uid())
  )
  AND EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = client_notes.client_id AND client.org_id = client_notes.org_id
  )
);

DROP POLICY IF EXISTS "Authors and admins delete client notes" ON public.client_notes;
CREATE POLICY "Authors and admins delete client notes"
ON public.client_notes FOR DELETE TO authenticated
USING (
  client_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = client_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (membership.role IN ('owner', 'admin') OR client_notes.author_id = auth.uid())
  )
);

-- Row policies evaluate the old and new rows separately. Compare fields here
-- so an author may edit an already-pinned note without changing its pin.
CREATE OR REPLACE FUNCTION public.guard_client_note_write()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.client_id IS DISTINCT FROM OLD.client_id
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
  ) THEN
    RAISE EXCEPTION 'Client note ownership cannot be changed' USING ERRCODE = '42501';
  END IF;

  IF (CASE WHEN TG_OP = 'INSERT' THEN NEW.is_pinned IS TRUE
           ELSE NEW.is_pinned IS DISTINCT FROM OLD.is_pinned END)
    AND NOT EXISTS (
      SELECT 1 FROM public.org_memberships AS membership
      WHERE membership.org_id = NEW.org_id AND membership.user_id = auth.uid()
        AND membership.role IN ('owner', 'admin')
    )
  THEN
    RAISE EXCEPTION 'Only organization owners and admins can pin notes' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_client_note_write ON public.client_notes;
CREATE TRIGGER guard_client_note_write
BEFORE INSERT OR UPDATE ON public.client_notes
FOR EACH ROW EXECUTE FUNCTION public.guard_client_note_write();

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active members manage contacts" ON public.contacts;
DROP POLICY IF EXISTS "Active team manages contacts" ON public.contacts;
CREATE POLICY "Active team manages contacts"
ON public.contacts FOR ALL TO authenticated
USING (
  contacts.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = contacts.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
)
WITH CHECK (
  contacts.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = contacts.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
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
-- Authenticated grants remain SELECT-only. Both predicates scope the policy if write grants are added.
DROP POLICY IF EXISTS "Active team accesses visible project health" ON public.project_health;
CREATE POLICY "Active team accesses visible project health"
ON public.project_health FOR ALL TO authenticated
USING (
  project_health.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_health.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (
        membership.role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1 FROM public.project_members AS assignment
          WHERE assignment.project_id = project_health.project_id AND assignment.user_id = auth.uid()
        )
      )
  )
  AND EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = project_health.project_id AND project.org_id = project_health.org_id
  )
)
WITH CHECK (
  project_health.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_health.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (
        membership.role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1 FROM public.project_members AS assignment
          WHERE assignment.project_id = project_health.project_id AND assignment.user_id = auth.uid()
        )
      )
  )
  AND EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = project_health.project_id AND project.org_id = project_health.org_id
  )
);

ALTER TABLE public.project_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active team manages project notes" ON public.project_notes;
DROP POLICY IF EXISTS "Active team manages visible project notes" ON public.project_notes;
CREATE POLICY "Active team manages visible project notes"
ON public.project_notes FOR ALL TO authenticated
USING (
  project_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (
        membership.role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1 FROM public.project_members AS assignment
          WHERE assignment.project_id = project_notes.project_id AND assignment.user_id = auth.uid()
        )
      )
  )
  AND EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = project_notes.project_id AND project.org_id = project_notes.org_id
  )
)
WITH CHECK (
  project_notes.org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = project_notes.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (
        membership.role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1 FROM public.project_members AS assignment
          WHERE assignment.project_id = project_notes.project_id AND assignment.user_id = auth.uid()
        )
      )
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
