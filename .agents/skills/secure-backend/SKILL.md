---
name: secure-backend
description: Security and performance checklist. Use for any server, database, auth, payment, webhook or file change.
---
# Secure backend

For every tRPC procedure, server action and route handler:
1. Get user, organization and role from the server session. Never trust them from input.
2. Check role and ownership of the exact record.
3. Validate input with Zod, with length and size limits.
4. Query through `createDrizzleClient` / `withRLS`. Bare `db` is only for background jobs and
   audit logs, always filtered by organization.
5. Rate limit mutations and every public token endpoint.
6. Return safe errors. No SQL or stack traces to the client, no personal data in logs.

- Webhooks: verify the signature on the raw body, ignore repeated event ids, respond fast,
  do slow work in Inngest.
- Money: server calculates amounts in integer cents. Use idempotency keys, and handle an
  invoice whose amount changed after a payment intent was created.
- Invite and signing tokens: random, stored hashed, expiring, single use.
- Files: check type and size on the server, private buckets, short-lived signed URLs.
- Speed: paginate lists, avoid N+1 queries, index the columns you filter on.

Every auth, tenant or money fix needs a test that fails without the fix.
