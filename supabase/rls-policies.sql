-- ============================================================================
-- ClientSpace — Task 03: RLS Policies + Auth Trigger
-- ============================================================================
-- Apply this entire file in the Supabase SQL Editor.
--
-- Prerequisites:
--   1. Drizzle migrations through 0023 applied with `bun run db:migrate`
--   2. Tables already have `.enableRLS()` in the Drizzle schema
--
-- Security model:
--   Owner/Admin → Full org access
--   Member      → Only project_members-assigned projects
--   Client      → Only projects mapped to their client_id
-- ============================================================================

-- ================================================================
-- 1. Enable RLS on ALL tables (PRD §12: "RLS per org on every table")
-- ================================================================
-- NOTE: .enableRLS() in Drizzle schema already does this at push time.
-- These ALTER statements are idempotent safety nets.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE csat_responses ENABLE ROW LEVEL SECURITY;


-- ================================================================
-- 2. Core Identity Policies
-- ================================================================

-- USERS: Users can read their own profile
CREATE POLICY "Users can see own profile"
ON users FOR SELECT
USING (auth.uid() = id);

-- USERS: Users can update their own profile
CREATE POLICY "Users can update own profile"
ON users FOR UPDATE
USING (auth.uid() = id);

-- ORG MEMBERSHIPS: Users can see their own memberships
CREATE POLICY "Users can view own memberships"
ON org_memberships FOR SELECT
USING (auth.uid() = user_id);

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

-- ORGANIZATIONS: Users can view orgs they belong to or own
CREATE POLICY "Members can view organization"
ON organizations FOR SELECT
USING (
  owner_id = auth.uid() OR
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = organizations.id
    AND org_memberships.user_id = auth.uid()
  )
);

-- ORGANIZATIONS: Users can create an organization
CREATE POLICY "Users can create organization"
ON organizations FOR INSERT
WITH CHECK (owner_id = auth.uid());

-- ORGANIZATIONS: Only owner can update org settings
CREATE POLICY "Owner can update organization"
ON organizations FOR UPDATE
USING (owner_id = auth.uid());


-- ================================================================
-- 3. Project Isolation & RBAC Policies
-- ================================================================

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

-- PROJECTS: INSERT — Only team members can create (NOT clients)
-- ⚠️ SECURITY FIX: Clients should not be able to create projects
-- ⚠️ CRITICAL: This uses is_org_member, NOT project_members.
-- A member cannot be assigned to a project that doesn't exist yet.
CREATE POLICY "Team can create projects (not clients)"
ON projects FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = projects.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin', 'member')
  )
);

-- PROJECTS: UPDATE — Owner/Admin update any; Member only assigned
CREATE POLICY "Team can update projects"
ON projects FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = projects.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
  OR
  (
    EXISTS (
      SELECT 1 FROM org_memberships
      WHERE org_memberships.org_id = projects.org_id
      AND org_memberships.user_id = auth.uid()
      AND org_memberships.role = 'member'
    )
    AND
    EXISTS (
      SELECT 1 FROM project_members
      WHERE project_members.project_id = projects.id
      AND project_members.user_id = auth.uid()
    )
  )
);

-- PROJECT MEMBERS: Viewable by anyone with project access
-- Leverages the projects RLS check bypass via a SECURITY DEFINER function to break infinite recursion.
CREATE OR REPLACE FUNCTION public.get_project_org(p_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT org_id FROM public.projects WHERE id = p_id;
$$;
REVOKE ALL ON FUNCTION public.get_project_org(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_org(uuid) TO authenticated;

CREATE POLICY "Project access dictates member viewing"
ON project_members FOR SELECT
USING (
  user_id = auth.uid() OR
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = get_project_org(project_members.project_id)
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
);

-- PROJECT MEMBERS: Only Owner/Admin can manage
CREATE POLICY "Owners and Admins manage project members"
ON project_members FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = get_project_org(project_members.project_id)
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
);


-- ================================================================
-- 4. Client & Invoice Policies
-- ================================================================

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

-- INVOICES: Only Owner/Admin can create invoices (NOT clients or members)
-- ⚠️ SECURITY FIX: Prevent clients from creating invoices
CREATE POLICY "Team can create invoices (not clients)"
ON invoices FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = invoices.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
);

-- INVOICES: Only owners and admins may change or delete invoice headers.
CREATE POLICY "Team manages invoices"
ON public.invoices FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = invoices.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
);

CREATE POLICY "Team deletes invoices"
ON public.invoices FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = invoices.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
);

-- INVOICE LINE ITEMS: Follow invoice visibility
CREATE POLICY "Invoice line items follow invoices"
ON invoice_line_items FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM invoices
    WHERE invoices.id = invoice_line_items.invoice_id
  )
);

-- Invoice line item writes require owner/admin rights on the parent invoice.
-- The predicate applies to both the existing and proposed invoice_id on UPDATE.
CREATE POLICY "Owners and admins manage invoice line items"
ON public.invoice_line_items FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.invoices AS invoice
    JOIN public.org_memberships AS membership ON membership.org_id = invoice.org_id
    WHERE invoice.id = invoice_line_items.invoice_id
      AND membership.user_id = auth.uid()
      AND membership.role IN ('owner', 'admin')
  )
);


-- ================================================================
-- 5. Asset & File Policies
-- ================================================================

-- ASSETS: Inherit project visibility (recursive RLS check)
CREATE POLICY "Project access dictates asset viewing"
ON assets FOR SELECT
USING (
  EXISTS (SELECT 1 FROM projects WHERE projects.id = assets.project_id)
);

-- Asset writes require access to the linked project in the same organization.
CREATE POLICY "Project access dictates asset creating"
ON public.assets FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = assets.project_id AND project.org_id = assets.org_id
  )
);

CREATE POLICY "Project access dictates asset updating"
ON public.assets FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = assets.project_id AND project.org_id = assets.org_id
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = assets.project_id AND project.org_id = assets.org_id
  )
);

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

-- FILE VERSIONS: Follow asset visibility
CREATE POLICY "File versions follow assets"
ON file_versions FOR SELECT
USING (
  EXISTS (SELECT 1 FROM assets WHERE assets.id = file_versions.asset_id)
);

-- FILE VERSIONS: Insert follows asset access
CREATE POLICY "File versions insertion"
ON file_versions FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM assets WHERE assets.id = file_versions.asset_id)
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

-- ================================================================
-- 6. Comments & Activity Policies
-- ================================================================

-- COMMENTS: Inherit project visibility
CREATE POLICY "Project access dictates comment viewing"
ON comments FOR SELECT
USING (
  EXISTS (SELECT 1 FROM projects WHERE projects.id = comments.project_id)
);

-- COMMENTS: Insert follows project access
CREATE POLICY "Project access dictates comment creating"
ON comments FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM projects WHERE projects.id = comments.project_id)
);

-- PRD §6.6: "Comments are NOT deletable by the author"
-- Intentionally no DELETE policy on comments — enforced at DB level.

-- ACTIVITY LOGS: Project-scoped or org-scoped visibility
CREATE POLICY "Activity log visibility"
ON activity_logs FOR SELECT
USING (
  (project_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM projects WHERE projects.id = activity_logs.project_id
  ))
  OR
  (project_id IS NULL AND EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = activity_logs.org_id
    AND org_memberships.user_id = auth.uid()
  ))
);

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

-- ================================================================
-- 7. Notification & Invitation Policies
-- ================================================================

-- NOTIFICATIONS: Users can only see their own
CREATE POLICY "Users can view own notifications"
ON notifications FOR SELECT
USING (auth.uid() = user_id);

-- NOTIFICATIONS: Users can mark their own as read
CREATE POLICY "Users can update own notifications"
ON notifications FOR UPDATE
USING (auth.uid() = user_id);

-- INVITATIONS: Team can view
CREATE POLICY "Team can view invitations"
ON invitations FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = invitations.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin', 'member')
  )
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

-- SHARE LINKS: Creator can view their own
CREATE POLICY "Users can view own share links"
ON share_links FOR SELECT
USING (auth.uid() = created_by);

-- SHARE LINKS: Users can create
CREATE POLICY "Users can create share links"
ON share_links FOR INSERT
WITH CHECK (auth.uid() = created_by);

-- Note: Guest token resolution (PRD §11) is handled via a
-- privileged server-side route that bypasses RLS entirely.


-- ================================================================
-- 8. Phase 2 Stub Table Policies
-- ================================================================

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

CREATE POLICY "Team can view contracts"
ON contracts FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = contracts.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin', 'member')
  )
);

CREATE POLICY "Project access dictates csat responses"
ON csat_responses FOR SELECT
USING (
  EXISTS (SELECT 1 FROM projects WHERE projects.id = csat_responses.project_id)
);


-- Enforce tenant consistency independently of the role-specific write policies.
DROP POLICY IF EXISTS "Projects reference clients in their organization" ON public.projects;
CREATE POLICY "Projects reference clients in their organization"
ON public.projects AS RESTRICTIVE FOR ALL TO authenticated
USING (true)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = projects.client_id AND client.org_id = projects.org_id
  )
);

DROP POLICY IF EXISTS "Invoices reference records in their organization" ON public.invoices;
CREATE POLICY "Invoices reference records in their organization"
ON public.invoices AS RESTRICTIVE FOR ALL TO authenticated
USING (true)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.clients AS client
    WHERE client.id = invoices.client_id AND client.org_id = invoices.org_id
  )
  AND (invoices.project_id IS NULL OR EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = invoices.project_id AND project.org_id = invoices.org_id
  ))
);

-- A row's organization is fixed for authenticated writes, including dual members.
CREATE OR REPLACE FUNCTION public.guard_organization_change()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated' AND NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'Organization cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_project_organization ON public.projects;
CREATE TRIGGER guard_project_organization BEFORE UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.guard_organization_change();

DROP TRIGGER IF EXISTS guard_invoice_organization ON public.invoices;
CREATE TRIGGER guard_invoice_organization BEFORE UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.guard_organization_change();

DROP TRIGGER IF EXISTS guard_asset_organization ON public.assets;
CREATE TRIGGER guard_asset_organization BEFORE UPDATE ON public.assets
FOR EACH ROW EXECUTE FUNCTION public.guard_organization_change();

DROP TRIGGER IF EXISTS guard_client_organization ON public.clients;
CREATE TRIGGER guard_client_organization BEFORE UPDATE ON public.clients
FOR EACH ROW EXECUTE FUNCTION public.guard_organization_change();

-- Keep unchanged statuses editable by assigned members.
CREATE OR REPLACE FUNCTION public.guard_project_terminal_status()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated'
    AND NEW.status IN ('completed', 'archived')
    AND (CASE WHEN TG_OP = 'INSERT' THEN true ELSE NEW.status IS DISTINCT FROM OLD.status END)
    AND NOT EXISTS (
      SELECT 1 FROM public.org_memberships AS membership
      WHERE membership.org_id = NEW.org_id
        AND membership.user_id = auth.uid()
        AND membership.role IN ('owner', 'admin')
    )
  THEN
    RAISE EXCEPTION 'Only owners and admins can complete or archive projects'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_project_terminal_status ON public.projects;
CREATE TRIGGER guard_project_terminal_status BEFORE INSERT OR UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.guard_project_terminal_status();

-- Clients may approve assets and finalize uploads. Comparing OLD and NEW keeps
-- the deletion fields immutable for them without blocking those other updates.
CREATE OR REPLACE FUNCTION public.guard_asset_deletion_state()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated'
    AND (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
      OR to_jsonb(NEW)->'deleted_by' IS DISTINCT FROM to_jsonb(OLD)->'deleted_by')
    AND NOT EXISTS (
      SELECT 1 FROM public.org_memberships AS membership
      WHERE membership.org_id = OLD.org_id
        AND membership.org_id = NEW.org_id
        AND membership.user_id = auth.uid()
        AND membership.role IN ('owner', 'admin', 'member')
    )
  THEN
    RAISE EXCEPTION 'Only project team members can change asset deletion state'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_asset_deletion_state ON public.assets;
CREATE TRIGGER guard_asset_deletion_state
BEFORE UPDATE ON public.assets
FOR EACH ROW EXECUTE FUNCTION public.guard_asset_deletion_state();


-- ================================================================
-- 9. Storage Policies (Supabase Storage)
-- ================================================================
-- Path convention: {org_id}/{project_id}/...
-- storage.foldername(name) returns directory segments (filename stripped):
--   Path: {org_id}/{project_id}/Client Uploads/file.png
--         [1] = org_id
--         [2] = project_id
--         [3] = subfolder name ("Client Uploads")

-- Provision invoices-pdf, contracts-pdf, and signatures as private buckets with
-- src/db/seed/setup-invoice-storage.ts. Document delivery uses authorized signed URLs.
INSERT INTO storage.buckets (id, name, public)
VALUES ('project-files', 'project-files', false)
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS file_versions_storage_path_idx ON public.file_versions (storage_path);

-- Allow downloads only for live assets with matching version and object keys.
DROP POLICY IF EXISTS "Project members can read files" ON storage.objects;
CREATE POLICY "Project members can read files"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'project-files'
  AND EXISTS (
    SELECT 1 FROM public.file_versions AS version
    JOIN public.assets AS asset ON asset.id = version.asset_id
    JOIN public.projects AS project ON project.id = asset.project_id
    WHERE version.storage_path = storage.objects.name
      AND version.org_id = asset.org_id
      AND project.org_id = asset.org_id
      AND asset.deleted_at IS NULL
      AND project.id::text = (storage.foldername(storage.objects.name))[2]
      AND project.org_id::text = (storage.foldername(storage.objects.name))[1]
  )
);

-- The server authorizes the exact project and folder before signing an upload.
DROP POLICY IF EXISTS "Team can upload files" ON storage.objects;
DROP POLICY IF EXISTS "Clients can upload to Client Uploads folder" ON storage.objects;


-- ================================================================
-- 11. Auth Trigger: Sync auth.users → public.users
-- ================================================================
-- When a new user signs up via Supabase Auth, auto-create a row
-- in the public users table. Without this, RLS blocks everything
-- because org_memberships joins to users.id.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1)));
  RETURN NEW;
END;
$$;

-- Drop if exists to make this idempotent
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();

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
