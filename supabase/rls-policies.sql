-- ============================================================================
-- ClientSpace — Task 03: RLS Policies + Auth Trigger
-- ============================================================================
-- Apply this entire file in the Supabase SQL Editor.
--
-- Prerequisites:
--   1. All 19 tables created via Drizzle `db:push` (Task 02)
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

-- PROJECTS: SELECT — Role-Based Isolation
-- ⚠️ SECURITY FIX: Check that client status is 'active'
CREATE POLICY "Role-based project viewing"
ON projects FOR SELECT
USING (
  -- 1. Owner/Admin: All projects in org
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = projects.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin')
  )
  OR
  -- 2. Member: Only projects they are explicitly assigned to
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
  OR
  -- 3. Client: Only projects mapped to their client_id AND status is 'active'
  EXISTS (
    SELECT 1 FROM clients
    WHERE clients.id = projects.client_id
    AND clients.org_id = projects.org_id
    AND clients.user_id = auth.uid()
    AND clients.status = 'active'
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
CREATE OR REPLACE FUNCTION get_project_org(p_id uuid) RETURNS uuid AS $$
  SELECT org_id FROM projects WHERE id = p_id;
$$ LANGUAGE sql SECURITY DEFINER;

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

-- CLIENTS: Team (owner/admin/member) sees all in org; Client sees self if active
-- ⚠️ SECURITY FIX: Clients can only view their own record if status is 'active'
CREATE POLICY "Client visibility"
ON clients FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = clients.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin', 'member')
  )
  OR
  (user_id = auth.uid() AND status = 'active')
);

-- CLIENTS: Team manages clients
CREATE POLICY "Team manages clients"
ON clients FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = clients.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin', 'member')
  )
);

-- CLIENTS: Allow users to link themselves via valid invitation
CREATE POLICY "Users can accept client invitations"
ON clients FOR UPDATE
USING (
  auth.uid() IS NOT NULL
  AND user_id IS NULL  -- Only unlinked clients
  AND EXISTS (
    SELECT 1 FROM invitations
    WHERE invitations.client_id = clients.id
    AND invitations.email = (SELECT email FROM public.users WHERE id = auth.uid())
    AND invitations.status = 'pending'
    AND invitations.type = 'client'
    AND invitations.expires_at > NOW()
  )
)
WITH CHECK (user_id = auth.uid());

-- INVOICES: Team sees all in org; Client sees their own via client_id AND status='active'
-- ⚠️ SECURITY FIX: Check that client status is 'active'
-- ⚠️ Client sees ONLY invoices linked to their client_id — not all org invoices.
CREATE POLICY "Invoice visibility"
ON invoices FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM org_memberships
    WHERE org_memberships.org_id = invoices.org_id
    AND org_memberships.user_id = auth.uid()
    AND org_memberships.role IN ('owner', 'admin', 'member')
  )
  OR
  EXISTS (
    SELECT 1 FROM clients
    WHERE clients.id = invoices.client_id
    AND clients.org_id = invoices.org_id
    AND clients.user_id = auth.uid()
    AND clients.status = 'active'
  )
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

-- FOLDERS: Follow project access
CREATE POLICY "Folders follow projects"
ON folders FOR ALL
USING (
  EXISTS (SELECT 1 FROM projects WHERE projects.id = folders.project_id)
);

-- MILESTONES: Follow project access
CREATE POLICY "Milestones follow projects"
ON milestones FOR ALL
USING (
  EXISTS (SELECT 1 FROM projects WHERE projects.id = milestones.project_id)
);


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

-- ACTIVITY LOGS: System/server routes generate logs
CREATE POLICY "System generates activity logs"
ON activity_logs FOR INSERT
WITH CHECK (true); -- Restricted to privileged server routes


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

-- INVITATIONS: Users can accept their own invitations
CREATE POLICY "Users can accept invitations"
ON invitations FOR UPDATE
USING (
  auth.uid() IS NOT NULL
  AND email = (SELECT email FROM public.users WHERE id = auth.uid())
  AND status = 'pending'
  AND type = 'client'
  AND expires_at > NOW()
)
WITH CHECK (
  status = 'accepted'
  AND accepted_at IS NOT NULL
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

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop if exists to make this idempotent
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION handle_new_user();
