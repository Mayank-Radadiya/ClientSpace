-- Apply after phase13-p4-features-rls.sql.
BEGIN;

ALTER POLICY "Invoice visibility" ON public.invoices
USING (
  EXISTS (
    SELECT 1 FROM public.org_memberships
    WHERE org_memberships.org_id = invoices.org_id
      AND org_memberships.user_id = auth.uid()
      AND org_memberships.role IN ('owner', 'admin', 'member')
  )
  OR (
    status <> 'draft'
    AND EXISTS (
      SELECT 1 FROM public.clients
      WHERE clients.id = invoices.client_id
        AND clients.org_id = invoices.org_id
        AND clients.user_id = auth.uid()
        AND clients.status = 'active'
    )
  )
);

-- Enforce assignment on both the existing row and any row a member writes.
DROP POLICY IF EXISTS "Members access assigned project digests" ON public.status_digests;
CREATE POLICY "Members access assigned project digests"
ON public.status_digests AS RESTRICTIVE FOR ALL TO authenticated
USING (
  public.phase4_org_role(org_id) IS DISTINCT FROM 'member'
  OR EXISTS (
    SELECT 1 FROM public.project_members AS assignment
    WHERE assignment.project_id = status_digests.project_id
      AND assignment.user_id = auth.uid()
  )
);

CREATE OR REPLACE FUNCTION public.phase14_advance_digest_revision()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.updated_at := now();
  ELSE
    -- The editor compares revisions at JavaScript Date's millisecond precision.
    NEW.updated_at := GREATEST(now(), OLD.updated_at + interval '1 millisecond');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS phase14_advance_digest_revision ON public.status_digests;

-- Repair revisions that the digest editor cannot round-trip.
UPDATE public.status_digests
SET updated_at = now()
WHERE NOT isfinite(updated_at)
   OR updated_at < timestamptz '1970-01-01 00:00:00+00'
   OR updated_at > timestamptz '9999-12-31 23:59:59+00';

CREATE TRIGGER phase14_advance_digest_revision BEFORE INSERT OR UPDATE ON public.status_digests
FOR EACH ROW EXECUTE FUNCTION public.phase14_advance_digest_revision();

-- Journal entries use both the status_digest marker and the email_ action prefix.
DROP POLICY IF EXISTS "Digest delivery journal requires service access" ON public.activity_logs;
CREATE POLICY "Digest delivery journal requires service access"
ON public.activity_logs AS RESTRICTIVE FOR INSERT TO anon, authenticated
WITH CHECK (
  (metadata->>'entity_type') IS DISTINCT FROM 'status_digest'
  AND left(event_type, 6) IS DISTINCT FROM 'email_'
);

-- Table-wide privileges would bypass the per-column restriction.
REVOKE SELECT, INSERT, UPDATE ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
REVOKE SELECT (slack_webhook_url), INSERT (slack_webhook_url), UPDATE (slack_webhook_url)
  ON public.organizations FROM PUBLIC, anon, authenticated;

GRANT SELECT (id, name, slug, logo_url, address, tax_number, logo_mark_url,
  accent_color, accent_color_dark, brand_name, favicon_url, powered_by_hidden,
  custom_email_domain, custom_email_from_name, custom_email_verified, custom_email_domain_id,
  plan, owner_id, next_invoice_number, stripe_customer_id, custom_domain, custom_domain_verified,
  custom_domain_status, custom_domain_error, custom_domain_added_at, custom_domain_verified_at,
  whatsapp_enabled, ai_summaries_opt_in, stripe_account_id, stripe_onboarding_complete,
  stripe_default_currency, created_at, updated_at)
  ON public.organizations TO authenticated;
GRANT INSERT (id, name, slug, logo_url, address, tax_number, logo_mark_url,
  accent_color, accent_color_dark, brand_name, favicon_url, powered_by_hidden,
  custom_email_domain, custom_email_from_name, custom_email_verified, custom_email_domain_id,
  plan, owner_id, next_invoice_number, stripe_customer_id, custom_domain, custom_domain_verified,
  custom_domain_status, custom_domain_error, custom_domain_added_at, custom_domain_verified_at,
  whatsapp_enabled, ai_summaries_opt_in, stripe_account_id, stripe_onboarding_complete,
  stripe_default_currency, created_at, updated_at)
  ON public.organizations TO authenticated;
GRANT UPDATE (id, name, slug, logo_url, address, tax_number, logo_mark_url,
  accent_color, accent_color_dark, brand_name, favicon_url, powered_by_hidden,
  custom_email_domain, custom_email_from_name, custom_email_verified, custom_email_domain_id,
  plan, owner_id, next_invoice_number, stripe_customer_id, custom_domain, custom_domain_verified,
  custom_domain_status, custom_domain_error, custom_domain_added_at, custom_domain_verified_at,
  whatsapp_enabled, ai_summaries_opt_in, stripe_account_id, stripe_onboarding_complete,
  stripe_default_currency, created_at, updated_at)
  ON public.organizations TO authenticated;

COMMIT;
