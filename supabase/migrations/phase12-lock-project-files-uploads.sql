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
