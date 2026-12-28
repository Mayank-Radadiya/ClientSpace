CREATE TYPE "public"."contract_status" AS ENUM('draft', 'sent', 'viewed', 'signed', 'declined', 'expired');--> statement-breakpoint
-- Never guess the client from a signer or another project in the workspace.
ALTER TABLE public.contracts
  ADD COLUMN client_id uuid,
  ADD COLUMN title text,
  ADD COLUMN signer_ip text,
  ADD COLUMN pdf_url text;
--> statement-breakpoint
UPDATE public.contracts AS c
SET client_id = p.client_id,
    title = coalesce(nullif(btrim(p.name), ''), 'Contract ' || c.id),
    signer_ip = c.ip_address,
    pdf_url = c.document_url
FROM public.projects AS p
JOIN public.clients AS client ON client.id = p.client_id AND client.org_id = p.org_id
WHERE p.id = c.project_id AND p.org_id = c.org_id;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.contracts WHERE client_id IS NULL OR title IS NULL) THEN
    RAISE EXCEPTION 'Legacy contracts require a same-organization project and client. Reconcile ownership before retrying 0011.';
  END IF;
  IF EXISTS (
    SELECT FROM public.contracts
    WHERE status IS NULL OR status NOT IN ('pending', 'draft', 'sent', 'viewed', 'signed', 'declined', 'expired')
       OR (signed_at IS NOT NULL AND status <> 'signed')
  ) THEN
    RAISE EXCEPTION 'Legacy contracts have unknown or conflicting signature status. Reconcile before retrying 0011.';
  END IF;
END $$;
--> statement-breakpoint
-- Retain the original signer identity and evidence outside the API schema.
CREATE SCHEMA IF NOT EXISTS migration_archive;
--> statement-breakpoint
REVOKE ALL ON SCHEMA migration_archive FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TABLE migration_archive.contracts_0011 AS
  SELECT id, project_id, org_id, signer_id, status, ip_address, signed_at, document_url, created_at
  FROM public.contracts;
--> statement-breakpoint
REVOKE ALL ON migration_archive.contracts_0011 FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
ALTER TABLE public.contracts
  ALTER COLUMN client_id SET NOT NULL,
  ALTER COLUMN title SET NOT NULL,
  ALTER COLUMN status DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE public.contracts ALTER COLUMN status TYPE public.contract_status
  USING (CASE WHEN status = 'pending' THEN 'draft' ELSE status END)::public.contract_status;
--> statement-breakpoint
ALTER TABLE public.contracts
  ALTER COLUMN status SET DEFAULT 'draft',
  ALTER COLUMN status SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "body_html" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "body_plain_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signing_token" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signing_token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signer_name" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signer_email" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signature_image_url" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signature_hash" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signer_user_agent" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "declined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "decline_reason" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contracts_org_client_idx" ON "contracts" USING btree ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "contracts_org_project_idx" ON "contracts" USING btree ("org_id","project_id");--> statement-breakpoint
CREATE INDEX "contracts_signing_token_idx" ON "contracts" USING btree ("signing_token");--> statement-breakpoint
ALTER TABLE "contracts" DROP COLUMN "signer_id";--> statement-breakpoint
ALTER TABLE "contracts" DROP COLUMN "ip_address";--> statement-breakpoint
ALTER TABLE "contracts" DROP COLUMN "document_url";--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_signing_token_unique" UNIQUE("signing_token");