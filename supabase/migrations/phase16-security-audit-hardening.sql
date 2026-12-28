-- Apply after Phase 15 and the token-safe contract router.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('phase16-security-audit-hardening'));

CREATE OR REPLACE FUNCTION public.get_project_org(p_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT org_id FROM public.projects WHERE id = p_id;
$$;
REVOKE ALL ON FUNCTION public.get_project_org(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_org(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1)));
  RETURN NEW;
END;
$$;

-- Only the token-verifying server transaction can accept as an invitee.
DROP POLICY IF EXISTS "Users can accept client invitations" ON public.clients;
DROP POLICY IF EXISTS "Users can accept invitations" ON public.invitations;
DROP POLICY IF EXISTS "Team manages clients" ON public.clients;
DROP POLICY IF EXISTS "Client visibility" ON public.clients;
CREATE POLICY "Client visibility"
ON public.clients FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = clients.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
  OR (user_id = auth.uid() AND status = 'active' AND lifecycle_status <> 'archived')
);

CREATE OR REPLACE FUNCTION public.can_manage_clients(target_org_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_memberships
    WHERE org_id = target_org_id AND user_id = auth.uid() AND role IN ('owner', 'admin')
  );
$$;
REVOKE ALL ON FUNCTION public.can_manage_clients(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_clients(uuid) TO authenticated;

DROP POLICY IF EXISTS "Admins create clients" ON public.clients;
CREATE POLICY "Admins create clients"
ON public.clients FOR INSERT TO authenticated
WITH CHECK (public.can_manage_clients(org_id));
DROP POLICY IF EXISTS "Admins update clients" ON public.clients;
CREATE POLICY "Admins update clients"
ON public.clients FOR UPDATE TO authenticated
USING (public.can_manage_clients(org_id))
WITH CHECK (public.can_manage_clients(org_id));
DROP POLICY IF EXISTS "Admins delete clients" ON public.clients;
CREATE POLICY "Admins delete clients"
ON public.clients FOR DELETE TO authenticated
USING (public.can_manage_clients(org_id));
DROP POLICY IF EXISTS "Admins update invitations" ON public.invitations;
CREATE POLICY "Admins update invitations"
ON public.invitations FOR UPDATE TO authenticated
USING (public.can_manage_clients(org_id))
WITH CHECK (
  public.can_manage_clients(org_id)
  AND (type <> 'client' OR EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = invitations.client_id AND client.org_id = invitations.org_id
      AND lower(client.email) = lower(invitations.email)
  ))
);

-- Invoker rights preserve project RLS for assigned members.
CREATE OR REPLACE FUNCTION public.can_edit_project_content(target_org_id uuid, target_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects AS project
    JOIN public.org_memberships AS membership ON membership.org_id = project.org_id
    WHERE project.id = target_project_id AND project.org_id = target_org_id
      AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
      AND (membership.role <> 'member' OR EXISTS (
        SELECT 1 FROM public.project_members AS assignment
        WHERE assignment.project_id = project.id AND assignment.user_id = auth.uid()
      ))
  );
$$;
REVOKE ALL ON FUNCTION public.can_edit_project_content(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_project_content(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Role-based project viewing" ON public.projects;
CREATE POLICY "Role-based project viewing"
ON public.projects FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = projects.org_id AND membership.user_id = auth.uid()
      AND (membership.role IN ('owner', 'admin') OR (
        membership.role = 'member' AND EXISTS (
          SELECT 1 FROM public.project_members AS assignment
          WHERE assignment.project_id = projects.id AND assignment.user_id = auth.uid()
        )
      ))
  )
  OR EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = projects.client_id AND client.org_id = projects.org_id
      AND client.user_id = auth.uid() AND client.status = 'active'
      AND client.lifecycle_status <> 'archived'
  )
);

DROP POLICY IF EXISTS "Invoice visibility" ON public.invoices;
CREATE POLICY "Invoice visibility"
ON public.invoices FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = invoices.org_id AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin', 'member')
  )
  OR (status <> 'draft' AND EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = invoices.client_id AND client.org_id = invoices.org_id
      AND client.user_id = auth.uid() AND client.status = 'active'
      AND client.lifecycle_status <> 'archived'
  ))
);

DROP POLICY IF EXISTS "Folders follow projects" ON public.folders;
CREATE POLICY "Folders follow projects"
ON public.folders FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.projects AS project
  WHERE project.id = folders.project_id AND project.org_id = folders.org_id
));
DROP POLICY IF EXISTS "Team creates folders" ON public.folders;
CREATE POLICY "Team creates folders"
ON public.folders FOR INSERT TO authenticated
WITH CHECK (public.can_edit_project_content(org_id, project_id));
DROP POLICY IF EXISTS "Team updates folders" ON public.folders;
CREATE POLICY "Team updates folders"
ON public.folders FOR UPDATE TO authenticated
USING (public.can_edit_project_content(org_id, project_id))
WITH CHECK (public.can_edit_project_content(org_id, project_id));
DROP POLICY IF EXISTS "Team deletes folders" ON public.folders;
CREATE POLICY "Team deletes folders"
ON public.folders FOR DELETE TO authenticated
USING (public.can_edit_project_content(org_id, project_id));

DROP POLICY IF EXISTS "Milestones follow projects" ON public.milestones;
CREATE POLICY "Milestones follow projects"
ON public.milestones FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.projects AS project
  WHERE project.id = milestones.project_id AND project.org_id = milestones.org_id
));
DROP POLICY IF EXISTS "Team creates milestones" ON public.milestones;
CREATE POLICY "Team creates milestones"
ON public.milestones FOR INSERT TO authenticated
WITH CHECK (public.can_edit_project_content(org_id, project_id));
DROP POLICY IF EXISTS "Team updates milestones" ON public.milestones;
CREATE POLICY "Team updates milestones"
ON public.milestones FOR UPDATE TO authenticated
USING (public.can_edit_project_content(org_id, project_id))
WITH CHECK (public.can_edit_project_content(org_id, project_id));
DROP POLICY IF EXISTS "Team deletes milestones" ON public.milestones;
CREATE POLICY "Team deletes milestones"
ON public.milestones FOR DELETE TO authenticated
USING (public.can_edit_project_content(org_id, project_id));

-- Comments, approvals and invoice creation append events inside withRLS.
DROP POLICY IF EXISTS "System generates activity logs" ON public.activity_logs;
REVOKE INSERT ON public.activity_logs FROM PUBLIC, anon;
GRANT INSERT ON public.activity_logs TO authenticated, service_role;
DROP POLICY IF EXISTS "Actors log activity in their workspace" ON public.activity_logs;
CREATE POLICY "Actors log activity in their workspace"
ON public.activity_logs FOR INSERT TO authenticated
WITH CHECK (
  actor_id = auth.uid()
  AND org_id::text = current_setting('app.current_org_id', true)
  AND EXISTS (
    SELECT 1 FROM public.org_memberships AS membership
    WHERE membership.org_id = activity_logs.org_id AND membership.user_id = auth.uid()
      AND (membership.role IN ('owner', 'admin', 'member') OR (
        membership.role = 'client' AND project_id IS NOT NULL
        AND event_type IN ('comment_added', 'file_approved', 'changes_requested')
      ))
  )
  AND (project_id IS NULL OR EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = activity_logs.project_id AND project.org_id = activity_logs.org_id
  ))
);

-- Table-level SELECT would override a column revocation.
REVOKE SELECT ON public.contracts FROM PUBLIC, anon, authenticated;
REVOKE SELECT (signing_token) ON public.contracts FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, org_id, project_id, client_id, title, status, body_html, body_plain_text,
  signing_token_expires_at, signer_name, signer_email, signature_image_url, signature_hash,
  document_snapshot, signing_hash_version, signer_ip, signer_user_agent, signed_at,
  viewed_at, declined_at,
  decline_reason, pdf_url, created_at, updated_at)
  ON public.contracts TO authenticated;
-- The baseline also runs on upgrade rehearsals before Drizzle 0022.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.contracts'::regclass
             AND attname = 'signed_client_email_sent_at' AND NOT attisdropped) THEN
    GRANT SELECT (signed_client_email_sent_at, signed_agency_email_sent_at)
      ON public.contracts TO authenticated;
  END IF;
END;
$$;
GRANT SELECT ON public.contracts TO service_role;

-- Client approvals change only review state. The server also finalizes uploads
-- by publishing the version it just inserted in the same transaction.
CREATE OR REPLACE FUNCTION public.guard_client_asset_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user <> 'authenticated' OR public.can_edit_project_content(OLD.org_id, OLD.project_id) THEN
    RETURN NEW;
  END IF;

  IF OLD.deleted_at IS NULL AND NEW.approval_status IN ('approved', 'changes_requested')
    AND (to_jsonb(NEW) - ARRAY['approval_status', 'updated_at']) =
        (to_jsonb(OLD) - ARRAY['approval_status', 'updated_at'])
  THEN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
  END IF;

  IF OLD.deleted_at IS NULL AND NEW.approval_status = 'pending_review'
    AND NEW.current_version_id IS DISTINCT FROM OLD.current_version_id
    AND current_setting('app.current_user_id', true) = auth.uid()::text
    AND current_setting('app.current_org_id', true) = OLD.org_id::text
    AND (to_jsonb(NEW) - ARRAY['approval_status', 'updated_at', 'type', 'current_version_id']) =
        (to_jsonb(OLD) - ARRAY['approval_status', 'updated_at', 'type', 'current_version_id'])
    AND EXISTS (
      SELECT 1 FROM public.file_versions AS version
      JOIN public.folders AS folder ON folder.id = OLD.folder_id
      WHERE folder.org_id = OLD.org_id AND folder.project_id = OLD.project_id
        AND folder.name = 'Client Uploads'
        AND version.id = NEW.current_version_id AND version.asset_id = OLD.id
        AND version.org_id = OLD.org_id AND version.uploaded_by = auth.uid()
        AND version.xmin = pg_current_xact_id()::xid
    )
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only the project team can edit asset metadata' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS guard_client_asset_update ON public.assets;
CREATE TRIGGER guard_client_asset_update BEFORE UPDATE ON public.assets
FOR EACH ROW EXECUTE FUNCTION public.guard_client_asset_update();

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
            AND client.lifecycle_status <> 'archived'
        ))
      )
  ) THEN
    RAISE EXCEPTION 'Sender must match the thread audience and sender role' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
