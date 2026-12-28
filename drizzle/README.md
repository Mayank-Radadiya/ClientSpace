# Database migrations

Use the entries in `meta/_journal.json` in order. The journal uses
`0017_pale_microbe.sql` to create `auth_events` and its enum. The unjournaled
`0017_auth_events.sql` is a historical alternative for the same objects.
Applying both on one database would cause duplicate-object errors. For a database
that used the standalone file, reconcile its schema and recorded history before
applying later journal entries. Migration 0018 adds the signup and MFA enum
labels. They are retained for existing audit records.

After the journaled migrations and base policies, apply
`supabase/migrations/phase11-v2-rls-completeness.sql`. This migration installs
the `plan_limits` policy in the same transaction that enables RLS for the table.
It also sets the grants and policies for the remaining application tables in
the RLS manifest. The Stripe receipt table uses the event ID as its primary
key. Its optional UUID references have no foreign key constraints so unmatched
receipts can still be recorded. Store only resolved or valid UUID values in
those fields.

`withSystemRLS` requires the database login to be allowed to assume the
`service_role` role. Its callers must scope queries to the records they are
authorized to process.

For a document storage cutover, deploy signed-URL readers and migrate legacy
references before running `bun run src/db/seed/setup-invoice-storage.ts`. The
script creates or updates `invoices-pdf`, `contracts-pdf`, and `signatures` as
private buckets. Existing public URLs stop serving files when their buckets
become private.

## Fresh installation

Use a Supabase database with its Auth and Storage schemas and roles. Keep the
application offline while installing the schema and grants. Run `bun run db:migrate`
through `0023_plan_catalog_invoice_integrity.sql` with a migration login.
Do not glob numbered files. Apply `supabase/rls-policies.sql` once, then apply
the following files from `supabase/migrations/` with stop-on-error enabled.
Record the release, target, filename, SHA-256 and successful application time
for each supplemental file separately from the Drizzle journal.

1. `phase5-security-hardening.sql`
2. `phase7-token-reuse-prevention.sql`
3. `phase8-fix-rls-auth-users.sql`
4. `phase9-fix-user-insert-policy.sql`
5. `phase10-client-portal-rls.sql`
6. `phase11-v2-rls-completeness.sql`
7. `phase12-lock-project-files-uploads.sql`
8. `phase13-p4-features-rls.sql` after Drizzle 0022 is installed
9. `phase14-security-polish-rls.sql` after deploying the app version that uses
   explicit organization column lists for reads and inserts
10. `phase15-release-security-hardening.sql` **app first**: deploy the version
    using service-only organization onboarding and serialized Connect binding,
    live billing membership checks, and portal reads without Stripe IDs before
    applying this migration. It is serialized and safe to apply twice.
11. `phase16-security-audit-hardening.sql` after deploying the contract router
    that checks signing tokens through the service role. Run this phase last,
    including after replaying older policies that restore invite acceptance or
    client visibility. The migration is transactional and safe to repeat.

## Existing database

Back up first and rehearse on a staging copy. Compare
`SELECT created_at, hash FROM drizzle.__drizzle_migrations ORDER BY created_at`
with journal `when` values and SHA-256 of each corresponding SQL file from the
deployed release. Direct SQL application does not populate this table.
The migrator uses timestamps to select pending migrations. Reconcile missing
history, standalone alternatives and schema drift before proceeding. Preserve
historical hashes and record any reviewed differences in the release log.

- 0004 tolerates the comment soft-delete column and self-FK from 0003.
  Confirm one `comments_parent_id_comments_id_fk` with `ON DELETE SET NULL`.
- 0008 now leaves transaction control to Drizzle. Its old embedded commit
  could partially commit a failed replay. Verify both indexes and history
  before retrying an interrupted deployment.
- 0011 uses `0011_purple_sasquatch.sql` only. Never also apply the historical
  `0011_contracts_esigning.sql`. Before upgrading a legacy table, resolve every
  missing or cross-organization project/client link and unknown or conflicting
  status. Pending becomes draft. The project name supplies the title, with
  a contract ID fallback. IP and document references move to `signer_ip` and
  `pdf_url`. Compare the original rows in the restricted
  `migration_archive.contracts_0011` with the converted records, including
  signer IDs and timestamps. Keep the archive outside exposed API schemas
  under the deployment's retention policy. Already upgraded installations
  must consult backups for any previously discarded evidence.

These historical SQL revisions change the hashes for 0004, 0008 and 0011.
Do not rerun them on an already migrated database. Before 0023, inspect both
invoice index definitions and reconcile duplicate numbers with the business
owner. The migration stops on duplicates. Retain issued-document history and
check each organization's next invoice counter after reconciliation.

```sql
SELECT org_id, number, count(*) FROM public.invoices
GROUP BY org_id, number HAVING count(*) > 1;

SELECT indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'invoices'
  AND indexname IN ('invoices_overdue_idx', 'invoices_org_status_due_date_idx');
```

Both indexes should cover `(org_id, status, due_date)`. Keep
`invoices_overdue_idx`. Allow for table locking during constraint creation.
Run `bun run db:migrate` for pending entries, then apply only missing
supplemental files in the order above, observing the app deployment points.

## Release verification

On each target confirm the latest journal entry, the supplemental release log
through Phase 16, and the following checks using the migration login.

```sql
SELECT plan, max_projects, max_clients, max_storage_gb, max_members
FROM public.plan_limits ORDER BY plan;

SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid = 'public.invoices'::regclass AND conname = 'invoices_org_number_key';

SELECT has_column_privilege('authenticated', 'public.organizations', 'name', 'SELECT') AS profile_read,
       has_column_privilege('authenticated', 'public.organizations', 'stripe_account_id', 'SELECT') AS account_read,
       has_column_privilege('authenticated', 'public.organizations', 'stripe_customer_id', 'SELECT') AS customer_read,
       has_column_privilege('authenticated', 'public.organizations', 'plan', 'UPDATE') AS plan_write;

SELECT has_table_privilege('anon', 'public.activity_logs', 'INSERT') AS public_log_write,
       has_function_privilege('anon', 'public.get_project_org(uuid)', 'EXECUTE') AS public_project_lookup,
       has_column_privilege('authenticated', 'public.contracts', 'signing_token', 'SELECT') AS token_read;
```

Expect Starter, Pro, Growth and Business, a unique key on `(org_id, number)`,
only the retained due-date index from the earlier check, and privileges
`true, false, false, false`. All three Phase 16 checks must return false.
0023 preserves existing plan rows. For missing
tiers zero denotes no configured cap. The repository specifies per-file
upload sizes only. Confirm workspace quotas with the product owner before
release. The organization FK requires a catalog row for each active tier.

Run `REQUIRE_ISOLATION_DB=1 bun run test tests/isolation` as a non-root user
with PostgreSQL 18 binaries. These tests replay disposable databases, including
legacy rows and repeated policy upgrades. Verify a staging owner can use the
workspace and an unrelated user cannot read its projects before enabling traffic.

## Phase 4 deployment details

Phase 15 reserves provider-managed organization fields for `service_role` and
removes direct authenticated reads of Stripe account/customer IDs. Authenticated
owners retain column grants for safe profile and branding edits. Onboarding
binds the session user as owner with a narrow service insert and database defaults.
Connect operations lock the organization, recheck live owner/admin membership,
and verify Stripe account metadata before creating any onboarding or login link.
Invoice numbering, domain verification, email configuration and Slack settings
already use scoped service writes and continue to do so.

Phase 13 installs the policies, column grants and triggers together in a
transaction and limits raw activity-log reads to the team. Apply Phase 13 before
deploying the Phase 4 application workers. Phase 14 hides draft invoices from
client reads, scopes member digest access to project assignments, and reserves
digest delivery journal writes for the service role. The database sets the
initial digest revision and advances it on updates. The Slack webhook destination
is read and written by the server through `withSystemRLS`.

Migration 0022 adds `UNIQUE (user_id, org_id)` on `notification_preferences`
before removing the user-only constraint and the now-redundant lookup index. The
previous constraint guarantees that the new key has no duplicates on a database
that followed the journal. Run this duplicate check if the live constraints
have drifted.

```sql
SELECT user_id, org_id, count(*)
FROM public.notification_preferences
GROUP BY user_id, org_id
HAVING count(*) > 1;
```

Resolve any duplicates through an approved data reconciliation before applying 0022. The migration preserves existing rows and the new unique constraint fails
if duplicate workspace preferences exist.

Phase 4 authenticated policies expect the organization context set by
`withRLS` and verify membership in that organization. Operations using
`withSystemRLS` bypass row policies, so each worker must authorize and scope its
own queries. In particular:

- **Share links.** P4-05 stores a hash in `share_links.token_hash` and populates
  the required legacy `share_links.token` with a separate, unique, non-routable
  random placeholder such as a newly generated UUID. Every insert uses a fresh
  placeholder. The resolver looks up the public token by its hash using
  `withSystemRLS` and validates the target, expiry, revocation, and view limit.
  Authenticated management uses explicit metadata projections and `RETURNING`
  columns. The grants exclude `token`, `token_hash`, and `password_hash`.
  Phase 13 assigns organizations to legacy links only when their targets resolve.
- **CSAT.** P4-06 issues a signed, expiring survey link and inserts a scored
  response at submission. Store the token hash, expiry and submission time with
  that response. The unique token hash rejects a second submission. An analytics
  projection can read `score`, `feedback` or `comment`, and the two response
  timestamps `created_at` and `submitted_at`. The service role can lock survey
  rows while checking project deletion. A database trigger rejects updates to
  existing responses.
- **Outbound webhooks.** Provision `WEBHOOK_ENCRYPTION_KEY` for P4-11 as a
  server-only, base64-encoded 32-byte key. P4-11 encrypts each signing secret in
  the application with AES-256-GCM before writing its versioned ciphertext
  envelope to `webhook_subscriptions.signing_secret_ciphertext`. The delivery
  worker reads ciphertext through `withSystemRLS`. Authenticated management
  uses explicit metadata projections and `RETURNING` columns that omit the
  ciphertext. Secret rotation is a service write.
- **Time and onboarding.** `projects.budget_minutes` is optional. Hourly rates
  are stored in the team-only `time_entries` table. A client completing a
  checklist item submits `status`, `completed_at`, and `completed_by`; the
  database stamps the completion time and updates `updated_at`.
