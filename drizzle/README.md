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

## Phase 4 deployment

Apply the journal through `0022_phase4_features.sql`. Apply the previously
deployed base policies and supplemental migrations in their original order on a
fresh installation. Apply these migrations from `supabase/migrations/` in order.

1. `phase11-v2-rls-completeness.sql`
2. `phase12-lock-project-files-uploads.sql`
3. `phase13-p4-features-rls.sql` after Drizzle 0022 is installed
4. `phase14-security-polish-rls.sql` after deploying the app version that uses
   explicit organization column lists for reads and inserts
5. `phase15-release-security-hardening.sql` **app first**: deploy the version
   using service-only organization onboarding and serialized Connect binding,
   live billing membership checks, and portal reads without Stripe IDs before
   applying this migration. It is serialized and safe to apply twice.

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
