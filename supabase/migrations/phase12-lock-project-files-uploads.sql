-- Deploy the service-backed getUploadToken before applying this migration.
BEGIN;

-- The server authorizes the exact project and folder before signing an upload.
DROP POLICY IF EXISTS "Team can upload files" ON storage.objects;
DROP POLICY IF EXISTS "Clients can upload to Client Uploads folder" ON storage.objects;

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

-- Client access follows a same-organization client record, including legacy rows.
DROP POLICY IF EXISTS "Role-based project viewing" ON public.projects;
CREATE POLICY "Role-based project viewing"
ON public.projects FOR SELECT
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

DROP POLICY IF EXISTS "Invoice visibility" ON public.invoices;
CREATE POLICY "Invoice visibility"
ON public.invoices FOR SELECT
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

-- INVOICES: Only owners and admins may change or delete invoice headers.
DROP POLICY IF EXISTS "Team manages invoices" ON public.invoices;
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

DROP POLICY IF EXISTS "Team deletes invoices" ON public.invoices;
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

-- Invoice line item writes require owner/admin rights on the parent invoice.
-- The predicate applies to both the existing and proposed invoice_id on UPDATE.
DROP POLICY IF EXISTS "Team manages invoice line items" ON public.invoice_line_items;
DROP POLICY IF EXISTS "Owners and admins manage invoice line items" ON public.invoice_line_items;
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

-- Asset writes require access to the linked project in the same organization.
DROP POLICY IF EXISTS "Project access dictates asset creating" ON public.assets;
CREATE POLICY "Project access dictates asset creating"
ON public.assets FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.projects AS project
    WHERE project.id = assets.project_id AND project.org_id = assets.org_id
  )
);

DROP POLICY IF EXISTS "Project access dictates asset updating" ON public.assets;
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

COMMIT;
