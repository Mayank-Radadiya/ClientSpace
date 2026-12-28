-- Never silently renumber issued invoices. See README.md for reconciliation.
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.invoices GROUP BY org_id, number HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate invoice numbers within an organization. Reconcile before retrying 0023.';
  END IF;
END $$;
--> statement-breakpoint
-- Zero preserves the existing uncapped behavior until workspace quotas are
-- configured. Per-file upload limits are separate. Keep operator-set rows.
INSERT INTO public.plan_limits (plan, max_projects, max_clients, max_storage_gb, max_members)
VALUES ('starter', 0, 0, 0, 0),
       ('pro', 0, 0, 0, 0),
       ('growth', 0, 0, 0, 0),
       ('business', 0, 0, 0, 0)
ON CONFLICT (plan) DO NOTHING;
--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_plan_plan_limits_plan_fk" FOREIGN KEY ("plan") REFERENCES "public"."plan_limits"("plan") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_number_key" UNIQUE("org_id","number");--> statement-breakpoint
DROP INDEX IF EXISTS "public"."invoices_org_status_due_date_idx";
