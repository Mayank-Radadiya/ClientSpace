CREATE TABLE "contract_clauses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"body_html" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contract_clauses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contract_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"body_html" text NOT NULL,
	"variables_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contract_templates_variables_array" CHECK (jsonb_typeof("contract_templates"."variables_json") = 'array')
);
--> statement-breakpoint
ALTER TABLE "contract_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_reminder_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"reminder_type" text NOT NULL,
	"recipient_email" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_reminder_logs_invoice_type_key" UNIQUE("invoice_id","reminder_type")
);
--> statement-breakpoint
ALTER TABLE "invoice_reminder_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "message_read_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_read_states_thread_user_key" UNIQUE("thread_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "message_read_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "message_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"project_id" uuid,
	"subject" text NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_threads_org_id_id_key" UNIQUE("org_id","id")
);
--> statement-breakpoint
ALTER TABLE "message_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"sender_role" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_sender_role_check" CHECK ("messages"."sender_role" IN ('team', 'client'))
);
--> statement-breakpoint
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "onboarding_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"required" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"action_url" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_checklist_items_project_key" UNIQUE("org_id","project_id","item_key"),
	CONSTRAINT "onboarding_checklist_items_status_check" CHECK ("onboarding_checklist_items"."status" IN ('pending', 'completed', 'skipped')),
	CONSTRAINT "onboarding_checklist_items_completion_check" CHECK (
      ("onboarding_checklist_items"."status" = 'completed') = ("onboarding_checklist_items"."completed_at" IS NOT NULL)
      AND ("onboarding_checklist_items"."completed_by" IS NULL OR "onboarding_checklist_items"."status" = 'completed')),
	CONSTRAINT "onboarding_checklist_items_sort_nonnegative" CHECK ("onboarding_checklist_items"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"milestones_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"folders_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"checklist_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_templates_milestones_array" CHECK (jsonb_typeof("project_templates"."milestones_json") = 'array'),
	CONSTRAINT "project_templates_folders_array" CHECK (jsonb_typeof("project_templates"."folders_json") = 'array'),
	CONSTRAINT "project_templates_checklist_array" CHECK (jsonb_typeof("project_templates"."checklist_json") = 'array')
);
--> statement-breakpoint
ALTER TABLE "project_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "recurring_invoice_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text NOT NULL,
	"currency" char(3) NOT NULL,
	"cadence" text NOT NULL,
	"interval_count" integer DEFAULT 1 NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"last_run_at" timestamp with time zone,
	"due_days" integer DEFAULT 30 NOT NULL,
	"tax_rate_bp" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"line_items_json" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"auto_send" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_invoice_schedules_currency_format" CHECK ("recurring_invoice_schedules"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "recurring_invoice_schedules_cadence_check" CHECK (
      "recurring_invoice_schedules"."cadence" IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
	CONSTRAINT "recurring_invoice_schedules_interval_positive" CHECK ("recurring_invoice_schedules"."interval_count" > 0),
	CONSTRAINT "recurring_invoice_schedules_due_days_nonnegative" CHECK ("recurring_invoice_schedules"."due_days" >= 0),
	CONSTRAINT "recurring_invoice_schedules_tax_rate_check" CHECK ("recurring_invoice_schedules"."tax_rate_bp" BETWEEN 0 AND 10000),
	CONSTRAINT "recurring_invoice_schedules_line_items_array" CHECK (jsonb_typeof("recurring_invoice_schedules"."line_items_json") = 'array')
);
--> statement-breakpoint
ALTER TABLE "recurring_invoice_schedules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "status_digests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"summary_markdown" text NOT NULL,
	"change_orders_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"sent_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "status_digests_project_period_key" UNIQUE("org_id","project_id","period_start","period_end"),
	CONSTRAINT "status_digests_period_order" CHECK ("status_digests"."period_end" >= "status_digests"."period_start"),
	CONSTRAINT "status_digests_status_check" CHECK ("status_digests"."status" IN ('draft', 'sent')),
	CONSTRAINT "status_digests_sent_check" CHECK (("status_digests"."status" = 'sent') = ("status_digests"."sent_at" IS NOT NULL)),
	CONSTRAINT "status_digests_change_orders_array" CHECK (jsonb_typeof("status_digests"."change_orders_json") = 'array')
);
--> statement-breakpoint
ALTER TABLE "status_digests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid,
	"user_id" uuid NOT NULL,
	"description" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"hourly_rate_cents" integer NOT NULL,
	"currency" char(3) NOT NULL,
	"billable" boolean DEFAULT true NOT NULL,
	"billed_invoice_id" uuid,
	"entry_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_entries_duration_positive" CHECK ("time_entries"."duration_minutes" > 0),
	CONSTRAINT "time_entries_rate_nonnegative" CHECK ("time_entries"."hourly_rate_cents" >= 0),
	CONSTRAINT "time_entries_currency_format" CHECK ("time_entries"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "time_entries_billed_requires_billable" CHECK ("time_entries"."billed_invoice_id" IS NULL OR "time_entries"."billable")
);
--> statement-breakpoint
ALTER TABLE "time_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"response_status" integer,
	"last_error" text,
	"next_retry_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_deliveries_subscription_event_key" UNIQUE("subscription_id","event_id"),
	CONSTRAINT "webhook_deliveries_status_check" CHECK ("webhook_deliveries"."status" IN ('pending', 'delivered', 'failed')),
	CONSTRAINT "webhook_deliveries_attempt_nonnegative" CHECK ("webhook_deliveries"."attempt_count" >= 0),
	CONSTRAINT "webhook_deliveries_response_status_check" CHECK ("webhook_deliveries"."response_status" BETWEEN 100 AND 599),
	CONSTRAINT "webhook_deliveries_delivered_check" CHECK (("webhook_deliveries"."status" = 'delivered') = ("webhook_deliveries"."delivered_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhook_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"url" text NOT NULL,
	"description" text,
	"events_json" jsonb NOT NULL,
	"signing_secret_ciphertext" text NOT NULL,
	"secret_prefix" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_subscriptions_org_id_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "webhook_subscriptions_events_array" CHECK (jsonb_typeof("webhook_subscriptions"."events_json") = 'array')
);
--> statement-breakpoint
ALTER TABLE "webhook_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Install the referenced keys before adding their foreign keys, and keep
-- uniqueness enforced throughout the notification preference key change.
ALTER TABLE "clients" ADD CONSTRAINT "clients_org_id_id_key" UNIQUE("org_id","id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_id_id_key" UNIQUE("org_id","id");--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_org_project_id_key" UNIQUE("org_id","project_id","id");--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_org_key" UNIQUE("user_id","org_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_org_id_id_key" UNIQUE("org_id","id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_org_id_id_client_id_key" UNIQUE("org_id","id","client_id");--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_user_id_unique";--> statement-breakpoint
DROP INDEX "notif_prefs_user_org_idx";--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signed_client_email_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "signed_agency_email_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD COLUMN "org_id" uuid;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD COLUMN "token_hash" text;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD COLUMN "comment" text;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "reserved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budget_minutes" integer;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "org_id" uuid;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "token_hash" text;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "scope" text;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "view_count" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "max_views" integer;--> statement-breakpoint
ALTER TABLE "contract_clauses" ADD CONSTRAINT "contract_clauses_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_clauses" ADD CONSTRAINT "contract_clauses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_templates" ADD CONSTRAINT "contract_templates_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_templates" ADD CONSTRAINT "contract_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_reminder_logs" ADD CONSTRAINT "invoice_reminder_logs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_reminder_logs" ADD CONSTRAINT "invoice_reminder_logs_invoice_org_fk" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_read_states" ADD CONSTRAINT "message_read_states_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_read_states" ADD CONSTRAINT "message_read_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_read_states" ADD CONSTRAINT "message_read_states_thread_org_fk" FOREIGN KEY ("org_id","thread_id") REFERENCES "public"."message_threads"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_client_org_fk" FOREIGN KEY ("org_id","client_id") REFERENCES "public"."clients"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_project_client_org_fk" FOREIGN KEY ("org_id","project_id","client_id") REFERENCES "public"."projects"("org_id","id","client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_thread_org_fk" FOREIGN KEY ("org_id","thread_id") REFERENCES "public"."message_threads"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_client_org_fk" FOREIGN KEY ("org_id","client_id") REFERENCES "public"."clients"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_checklist_items" ADD CONSTRAINT "onboarding_checklist_items_project_client_org_fk" FOREIGN KEY ("org_id","project_id","client_id") REFERENCES "public"."projects"("org_id","id","client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_schedules" ADD CONSTRAINT "recurring_invoice_schedules_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_schedules" ADD CONSTRAINT "recurring_invoice_schedules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_schedules" ADD CONSTRAINT "recurring_invoice_schedules_client_org_fk" FOREIGN KEY ("org_id","client_id") REFERENCES "public"."clients"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_schedules" ADD CONSTRAINT "recurring_invoice_schedules_project_client_org_fk" FOREIGN KEY ("org_id","project_id","client_id") REFERENCES "public"."projects"("org_id","id","client_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_digests" ADD CONSTRAINT "status_digests_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_digests" ADD CONSTRAINT "status_digests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_digests" ADD CONSTRAINT "status_digests_client_org_fk" FOREIGN KEY ("org_id","client_id") REFERENCES "public"."clients"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_digests" ADD CONSTRAINT "status_digests_project_client_org_fk" FOREIGN KEY ("org_id","project_id","client_id") REFERENCES "public"."projects"("org_id","id","client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_project_org_fk" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."projects"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_milestone_project_org_fk" FOREIGN KEY ("org_id","project_id","milestone_id") REFERENCES "public"."milestones"("org_id","project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_billed_invoice_org_fk" FOREIGN KEY ("org_id","billed_invoice_id") REFERENCES "public"."invoices"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_subscription_org_fk" FOREIGN KEY ("org_id","subscription_id") REFERENCES "public"."webhook_subscriptions"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_subscriptions" ADD CONSTRAINT "webhook_subscriptions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_subscriptions" ADD CONSTRAINT "webhook_subscriptions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contract_clauses_org_category_title_idx" ON "contract_clauses" USING btree ("org_id","category","title","id");--> statement-breakpoint
CREATE INDEX "contract_templates_org_name_idx" ON "contract_templates" USING btree ("org_id","name","id");--> statement-breakpoint
CREATE INDEX "invoice_reminder_logs_org_sent_idx" ON "invoice_reminder_logs" USING btree ("org_id","sent_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "message_read_states_org_user_idx" ON "message_read_states" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "message_threads_org_last_message_idx" ON "message_threads" USING btree ("org_id","last_message_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "message_threads_org_client_last_message_idx" ON "message_threads" USING btree ("org_id","client_id","last_message_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "message_threads_org_project_idx" ON "message_threads" USING btree ("org_id","project_id");--> statement-breakpoint
CREATE INDEX "messages_org_thread_created_idx" ON "messages" USING btree ("org_id","thread_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "onboarding_checklist_items_org_project_order_idx" ON "onboarding_checklist_items" USING btree ("org_id","project_id","sort_order","id");--> statement-breakpoint
CREATE INDEX "onboarding_checklist_items_org_client_idx" ON "onboarding_checklist_items" USING btree ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "project_templates_org_name_idx" ON "project_templates" USING btree ("org_id","name","id");--> statement-breakpoint
CREATE INDEX "recurring_invoice_schedules_org_client_idx" ON "recurring_invoice_schedules" USING btree ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "recurring_invoice_schedules_org_project_idx" ON "recurring_invoice_schedules" USING btree ("org_id","project_id");--> statement-breakpoint
CREATE INDEX "recurring_invoice_schedules_active_due_idx" ON "recurring_invoice_schedules" USING btree ("next_run_at","id") WHERE "recurring_invoice_schedules"."active";--> statement-breakpoint
CREATE INDEX "status_digests_org_client_period_idx" ON "status_digests" USING btree ("org_id","client_id","period_start" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "time_entries_org_project_date_idx" ON "time_entries" USING btree ("org_id","project_id","entry_date" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "time_entries_org_project_milestone_idx" ON "time_entries" USING btree ("org_id","project_id","milestone_id");--> statement-breakpoint
CREATE INDEX "time_entries_org_billed_invoice_idx" ON "time_entries" USING btree ("org_id","billed_invoice_id");--> statement-breakpoint
CREATE INDEX "time_entries_billable_unbilled_idx" ON "time_entries" USING btree ("org_id","project_id","entry_date","id") WHERE "time_entries"."billable" AND "time_entries"."billed_invoice_id" IS NULL;--> statement-breakpoint
CREATE INDEX "webhook_deliveries_org_subscription_created_idx" ON "webhook_deliveries" USING btree ("org_id","subscription_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_retry_idx" ON "webhook_deliveries" USING btree ("next_retry_at","id") WHERE "webhook_deliveries"."next_retry_at" IS NOT NULL AND "webhook_deliveries"."status" IN ('pending', 'failed');--> statement-breakpoint
CREATE INDEX "webhook_subscriptions_org_active_idx" ON "webhook_subscriptions" USING btree ("org_id","active","id");--> statement-breakpoint
ALTER TABLE "csat_responses" ADD CONSTRAINT "csat_responses_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD CONSTRAINT "csat_responses_project_client_org_fk" FOREIGN KEY ("org_id","project_id","client_id") REFERENCES "public"."projects"("org_id","id","client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "csat_responses" ADD CONSTRAINT "csat_responses_client_org_fk" FOREIGN KEY ("org_id","client_id") REFERENCES "public"."clients"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contracts_signed_notifications_pending_idx" ON "contracts" USING btree ("signed_at","id") WHERE "contracts"."status" = 'signed' AND "contracts"."signed_at" IS NOT NULL
        AND ("contracts"."signed_client_email_sent_at" IS NULL OR "contracts"."signed_agency_email_sent_at" IS NULL);--> statement-breakpoint
CREATE INDEX "csat_responses_org_submitted_idx" ON "csat_responses" USING btree ("org_id","submitted_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "invitations_in_use_reservation_idx" ON "invitations" USING btree ("status","reserved_at") WHERE "invitations"."status" = 'in_use';--> statement-breakpoint
CREATE INDEX "share_links_org_entity_idx" ON "share_links" USING btree ("org_id","entity_type","entity_id");--> statement-breakpoint
ALTER TABLE "csat_responses" ADD CONSTRAINT "csat_responses_token_hash_unique" UNIQUE("token_hash");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_token_hash_unique" UNIQUE("token_hash");--> statement-breakpoint
ALTER TABLE "csat_responses" ADD CONSTRAINT "csat_responses_token_submission_check" CHECK (
    "csat_responses"."token_hash" IS NULL OR (
      "csat_responses"."org_id" IS NOT NULL AND "csat_responses"."score" BETWEEN 1 AND 5
      AND "csat_responses"."expires_at" IS NOT NULL AND "csat_responses"."submitted_at" IS NOT NULL
      AND "csat_responses"."submitted_at" <= "csat_responses"."expires_at"
    ));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_budget_minutes_nonnegative" CHECK ("projects"."budget_minutes" >= 0);--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_scope_read_only" CHECK ("share_links"."scope" = 'read_only');--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_view_count_nonnegative" CHECK ("share_links"."view_count" >= 0);--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_max_views_positive" CHECK ("share_links"."max_views" > 0);
