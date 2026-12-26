-- Apply after Phase 14 and the application changes documented in drizzle/README.md.
BEGIN;

-- Serialize repeated deploys of this privilege cutover.
SELECT pg_advisory_xact_lock(hashtext('phase15-release-security-hardening'));

REVOKE INSERT, UPDATE, SELECT ON TABLE public.organizations FROM PUBLIC, anon, authenticated;

-- Table revocation alone does not remove Phase 14's per-column write grants.
-- Clear every column grant, including any inherited from an older deployment.
DO $$
DECLARE column_name text;
BEGIN
  FOR column_name IN
    SELECT attname FROM pg_attribute
    WHERE attrelid = 'public.organizations'::regclass AND attnum > 0 AND NOT attisdropped
  LOOP
    EXECUTE format('REVOKE INSERT (%I), UPDATE (%I) ON public.organizations FROM PUBLIC, anon, authenticated', column_name, column_name);
  END LOOP;
END;
$$;

REVOKE SELECT (stripe_account_id, stripe_customer_id, slack_webhook_url)
  ON public.organizations FROM PUBLIC, anon, authenticated;

GRANT INSERT (name, slug, logo_url, logo_mark_url, address, tax_number,
  accent_color, accent_color_dark, brand_name, favicon_url, custom_email_from_name,
  whatsapp_enabled, ai_summaries_opt_in, updated_at)
  ON public.organizations TO authenticated;
GRANT UPDATE (name, slug, logo_url, logo_mark_url, address, tax_number,
  accent_color, accent_color_dark, brand_name, favicon_url, custom_email_from_name,
  whatsapp_enabled, ai_summaries_opt_in, updated_at)
  ON public.organizations TO authenticated;

GRANT SELECT (id, name, slug, logo_url, address, tax_number, logo_mark_url,
  accent_color, accent_color_dark, brand_name, favicon_url, powered_by_hidden,
  custom_email_domain, custom_email_from_name, custom_email_verified, custom_email_domain_id,
  plan, owner_id, next_invoice_number, custom_domain, custom_domain_verified,
  custom_domain_status, custom_domain_error, custom_domain_added_at, custom_domain_verified_at,
  whatsapp_enabled, ai_summaries_opt_in, stripe_onboarding_complete,
  stripe_default_currency, created_at, updated_at)
  ON public.organizations TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.organizations TO service_role;
COMMIT;
