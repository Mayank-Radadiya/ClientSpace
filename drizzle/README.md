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
