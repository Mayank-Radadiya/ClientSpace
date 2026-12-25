CREATE TABLE "stripe_webhook_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"event_type" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"processed_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"invoice_id" uuid,
	"org_id" uuid
);
--> statement-breakpoint
ALTER TABLE "stripe_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "document_snapshot" text;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signing_hash_version" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "pdf_storage_bucket" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "pdf_storage_key" text;
--> statement-breakpoint
-- Service-only lock: stripe_webhook_events
REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON TABLE public.stripe_webhook_events TO service_role;
