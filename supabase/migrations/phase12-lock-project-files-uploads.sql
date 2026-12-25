-- Deploy the service-backed getUploadToken before applying this migration.
BEGIN;

-- The server authorizes the exact project and folder before signing an upload.
DROP POLICY IF EXISTS "Team can upload files" ON storage.objects;
DROP POLICY IF EXISTS "Clients can upload to Client Uploads folder" ON storage.objects;

-- Use both path segments so reads follow the referenced project.
DROP POLICY IF EXISTS "Project members can read files" ON storage.objects;
CREATE POLICY "Project members can read files"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'project-files'
  AND EXISTS (
    SELECT 1 FROM public.projects
    WHERE projects.id::text = (storage.foldername(storage.objects.name))[2]
      AND projects.org_id::text = (storage.foldername(storage.objects.name))[1]
  )
);

COMMIT;
