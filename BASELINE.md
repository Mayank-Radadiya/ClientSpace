# Phase 1B — security controls, payments and architecture baseline

**Read-only source review · 25 December 2026 · `b9b794c39ef84b7ce8bfc82b44ccb87b02436caa`**

## Executive summary

Start Phase 2 with the payment event contract, private document delivery, signing interoperability and a reproducible tenant-policy baseline. The source shows Stripe consumers without a corresponding local receiver, two incompatible invoice file representations and two different signing links. The code expresses tenant intent through membership context, explicit queries, transaction roles and storage policies. A two-organization run is still needed to establish enforcement.

| Critical | High | Medium | Low | Info | Total |
|---|---|---|---|---|---|
| 0 | 4 | 9 | 3 | 2 | 18 |

Severity ranks engineering and assurance work. The counts cover functional inconsistencies and control observations. No targeted vulnerability discovery, cryptanalysis, exploit testing or live isolation assessment was performed. A zero count does not certify safety. No development server, build, browser, database operation, migration, seed, reset, email or Stripe call was run. No environment files were opened. This review does not establish deployed bucket visibility, effective grants, external event producers, provider settings or active RLS policies.

**Inventory** — 21 mounted feature routers with 112 procedures, one unmounted implementation with four procedures, 45 actions in 15 files including one inline action, seven API route files with ten HTTP method bindings, ten registered jobs including three Stripe consumers, 58 Supabase policy declarations plus four storage declarations under `src/db`. ESLint reproduced **271 errors, 245 warnings and 42 boundary errors**.

Graphify was unavailable in this worktree. The main checkout's graph at `11549ab2` was used for navigation only. All evidence and counts refer to the assigned commit. The difference in tracked source from the graph revision includes `src/app/actions.ts`, absent here. Paths and line numbers are relative to this worktree. “Owner approval” applies to the supplied rule concerning sign-in design. No additional approval policy is assumed. Shared paths refer to proposed fixes, including conditional schema work. DB means `src/db/` and migrations means `drizzle/`.

## Findings in priority order

| ID | Severity | Area | Evidence | Description | Risk | Recommended fix | Owner approval? | Shared path? |
|---|---|---|---|---|---|---|---|---|
| B01 | High | Stripe delivery | `src/app/api/inngest/route.ts:16–22` | Three consumers are registered. The tracked API tree has no `/api/webhooks/stripe` route or local Stripe event producer. | This checkout alone cannot demonstrate automatic settlement or Connect updates. | Confirm any external ingress first. Assign one verified receiver, durable event identity and reconciliation tests. | No | DB + migrations for event receipts |
| B02 | High | Signing delivery | `src/features/contracts/server/router.ts:243–266`<br>`src/inngest/functions/contracts/processSignedContract.ts:225–242`<br>`src/app/(public)/sign/[token]/page.tsx:55–58` | The returned link uses the raw token. The email worker constructs a link from the stored digest. The page hashes the incoming value. | The two delivery channels do not round-trip the same link. | Use one issuance and delivery contract that keeps raw credentials transient. Verify with a local mail capture fixture. | No | No |
| B03 | High | Document delivery | `src/inngest/functions/invoices/generatePdf.ts:205–239`<br>`src/features/portal/server/router.ts:34–43`<br>`src/features/portal/server/router.ts:172` | The invoice worker saves an invoice bucket URL. The portal helper expects a project bucket object key. | Portal delivery and the invoice endpoint can disagree about the same file. | Persist typed bucket/key references and authorize private downloads at access time. Plan existing-row migration and retention. | No | DB + migrations if schema changes |
| B04 | High | Signing evidence | `src/app/(public)/sign/[token]/_components/signContract.ts:127–146`<br>`src/features/contracts/components/AuditTrailCard.tsx:54–64` | Signing records two time samples. The card checks digest format. | A format indicator cannot establish a reproducible document audit record. | Store one canonical timestamp and a versioned, immutable document snapshot. Verify evidence using that snapshot and present historical records accurately. | No | DB + migrations |
| B05 | Medium | Payment lifecycle | `src/features/portal/server/router.ts:526–569`<br>`src/inngest/functions/stripe/handlePaymentFailed.ts:46–84` | Retrieval specifies a connected account while creation specifies a platform destination. Failure processing separates state, logging and notifications. | Retries and out-of-order deliveries need deterministic accounting and communication. | Use one charge model for creation and retrieval. Make state transitions conditional and side effects unique per accepted event. | No | DB + migrations with B01 |
| B06 | Medium | Email delivery | `src/app/api/webhooks/resend/route.ts:24–60`<br>`src/app/api/webhooks/resend/route.ts:87–98` | The local verifier and provider header contract differ. Insert errors are logged before a success response. | Valid delivery or durable bounce suppression can fail silently. | Use provider verification and fixtures. Acknowledge after durable enqueue or insert, deduplicate and minimize recipient logging. | No | DB if deduplication needs schema |
| B07 | Medium | Tenant assurance | `src/db/createDrizzleClient.ts:63–85`<br>`supabase/rls-policies.sql:21–39`<br>`src/lib/trpc/init.ts:66–91` | The app selects an active membership and installs transaction-local identity. Policies are distributed across separate SQL scripts. | Static registration and declarations cannot establish the effective two-org result. | Version a policy manifest, compare grants and role configuration, then run the isolation suite described below in an isolated test environment. | No | DB + migrations |
| B08 | Medium | Upload consistency | `src/features/files/server/actions.ts:97–121`<br>`src/features/projects/project-detail/ProjectDetailPage.tsx:432–451`<br>`supabase/rls-policies.sql:556–565` | The signed upload and project detail flows build different key layouts. Storage checks interpret path segments as identifiers. | Identical files may be accepted in one UI and rejected in another. | Use a shared upload service, canonical keys and finalization checks for the object, owner, folder, parent asset and bytes. | No | No |
| B09 | Medium | Proxy routing | `src/proxy.ts:77–85`<br>`src/proxy.ts:195–203`<br>`src/proxy.ts:232–239` | Host classification, header cleanup and outgoing response metadata live in different branches. | Custom and first-party routing require a single tested request-context contract. | Normalize hosts, allow explicit domains and local test hosts, forward sanitized request headers and derive authority from verified membership. | No | No |
| B10 | Medium | Sign-in governance | `src/features/auth/schemas.ts:54–70`<br>`src/features/client-auth/schemas.ts:7–23`<br>`src/features/clients/schemas.ts:32–48` | Main and invitation flows express different password policies. | Changing these flows independently could lock out returning users or change onboarding. | Capture existing behavior in tests. Obtain owner approval before changing password rules, identity linking, login UX, lockout semantics or MFA. | Yes for changes | No |
| B11 | Medium | Background jobs | `src/inngest/functions/invoices/retryFailedPdfs.ts:20–25`<br>`src/db/createDrizzleClient.ts:141–149` | The scheduled retry obtains a session-resolving database client without passing an explicit context. | A scheduled run may lack a request session. | Give the retry worker a bounded service operation and test it with no browser session. | No | DB if new service helper |
| B12 | Medium | Signing context | `src/app/(public)/sign/[token]/page.tsx:14`<br>`src/app/(public)/sign/[token]/_components/signContract.ts:47–50`<br>`src/db/createDrizzleClient.ts:141–149` | Page loading and submitting a signature use different database contexts. | A recipient may reach the page yet be unable to submit under the intended link-only flow. | Test issuance through submission with the intended recipient context. Keep the authorized signing operation narrow and atomic. | No for existing flow | DB if new operation |
| B13 | Medium | Browser policy | `next.config.ts:31–46`<br>`src/features/portal/invoice/PaymentForm.tsx:4–10` | One script policy covers production and development. Interactive payments depend on external browser resources. | Changing policy without testing the payment screen can interrupt checkout. | Stage a report-only CSP with a tested payment resource list and nonce-based script loading. Verify before enforcement. | No | No |
| B14 | Low | Import lifecycle | `src/lib/stripe/server.ts:8–19`<br>`src/emails/send.ts:23`<br>`src/inngest/functions/notification-dispatch.ts:111` | Provider SDK initialization happens at module scope. | Importing a composed router or job may depend on unrelated runtime configuration. | Use lazy server-only factories and test import behavior without provider configuration. | No | No |
| B15 | Low | Architecture | `eslint.config.mjs:18–45`<br>`src/lib/trpc/root.ts:2–26` | ESLint reports 42 dependency direction errors. Router composition accounts for 21. | Broad exemptions would make future layering regressions harder to distinguish. | Classify the composition root explicitly and move shared contracts out of higher layers. Retain narrow dependency rules. | No | DB seed only |
| B16 | Low | Module cycle | `src/db/createDrizzleClient.ts:144`<br>`src/lib/auth/session.ts:3`<br>`src/lib/auth/getOrgMemberships.ts:2` | The database factory dynamically imports session resolution, which imports memberships, which imports the factory. | Implicit context complicates worker testing and dependency ownership. | Keep the transaction primitive independent of session selection. Move the session adapter above the DB layer. | No | DB |
| B17 | Info | Router registration | `src/lib/trpc/root.ts:15`<br>`src/features/organizations/server/router.ts:117`<br>`src/features/settings/server/organizationsRouter.ts:75` | Two routers carry the organizations name. The root imports the settings implementation. | A file-only count overstates the mounted surface by four procedures. | Confirm the custom-domain roadmap before combining or retiring routers. | No | No |
| B18 | Info | Operations | `src/app/api/health/route.ts:4–14`<br>`reset.ts:12–25` | The HTTP probe checks Redis. The separate reset utility performs destructive database maintenance. | A green cache probe says nothing about database or provider readiness. Reset needs an isolated operational context. | Label liveness and readiness separately. Restrict reset to explicitly disposable targets with confirmation. | No | No |

## Payment processing and event contracts — B01, B05, B06, B14

**Amount and authorization.** The portal accepts an invoice UUID. It resolves the caller's active client, reads invoice and organization through a scoped transaction, checks the client relation, excludes paid invoices and requires Connect onboarding (`src/features/portal/server/router.ts:451–516`). The payment amount and currency come from persisted invoice data. Authoring accepts quantities, unit prices, currency and tax basis points. The server rounds each item and then the tax, writing the resulting cents on creation and update (`src/features/invoices/server/mutations.ts:49–74` and `src/features/invoices/server/mutations.ts:258–279`). The invoice actions use owner/admin checks (`src/features/invoices/server/actions.ts:42–58`, `src/features/invoices/server/actions.ts:142–158`). Manual status changes are a distinct workflow at `src/features/invoices/server/actions.ts:229–294`. Keep their actor and audit trail separate from provider settlement.

**Connect and idempotency.** The account is Express, with an organization-scoped account creation key and hosted onboarding, status and login operations (`src/features/billing/server/router.ts:14–30`, `src/features/billing/server/router.ts:58–84`, `src/features/billing/server/router.ts:118–179`). The portal uses PaymentIntents and browser confirmation (`src/features/portal/invoice/PaymentForm.tsx:96`). No Checkout Session creation was found in tracked source. Retrieval passes the connected account. Creation supplies on-behalf-of, a transfer destination, invoice/number/org/client metadata and automatic payment methods, with no explicit application fee or client-provided fee. The idempotency key uses the invoice ID. The intent ID is persisted in a separate transaction (`src/features/portal/server/router.ts:526–584`). Confirm the business fee policy before changing it. Specify how edits, canceled intents, retries and payment confirmation interact.

### All Stripe consumers

Registered together in `src/app/api/inngest/route.ts:19–22`. The data shapes below are the handlers' TypeScript assertions. Runtime validation remains unverified. All three configure three retries. These are internal event names.

| Event | Exact data fields | Worker and transition |
|---|---|---|
| `stripe/payment.succeeded` | `paymentIntentId: string, amount: number, currency: string, paymentMethod: string, invoiceId: string \| null` | `src/inngest/functions/stripe/handlePaymentSucceeded.ts:12–60` resolves by invoice ID then stored intent, skips missing invoice, writes paid, paidAt, paymentMethod and updatedAt. Lines 62–108 log invoice.paid and notify the owner. |
| `stripe/payment.failed` | `paymentIntentId: string, errorMessage: string, invoiceId: string \| null` | `src/inngest/functions/stripe/handlePaymentFailed.ts:12–57` uses the same lookup and skip rule, retains a previously read paid state, otherwise writes sent and updatedAt. Lines 59–94 continue to log invoice.payment_failed with invoice.sent metadata and prepare owner notification. |
| `stripe/account.updated` | `stripeAccountId: string, chargesEnabled: boolean, payoutsEnabled: boolean` | `src/inngest/functions/stripe/handleAccountUpdated.ts:12–51` matches the connected account, skips unknown organizations and sets onboarding completion from chargesEnabled. payoutsEnabled is declared only. |

The workers use the direct DB export. Invoice updates precede separate activity and delivery steps. The success transition does not use the amount in its update. The contracts have no provider event ID field. Provider API idempotency keys and worker retries do not establish durable event deduplication. Use [Stripe's webhook guidance](https://docs.stripe.com/webhooks) for raw-body verification. Before applying transitions, reconcile the provider account, invoice, intent, amount and currency, persist a unique receipt, reject inconsistent transitions and emit effects once. Verify with synthetic fixtures for duplicate delivery, late failure after success, missing record, retry and conflicting totals. Confirm any existing external dispatcher before deployment.

The other seven jobs are notification dispatch (`src/inngest/functions/notification-dispatch.ts:122`), invoice PDF generation and nightly retry (`src/inngest/functions/invoices/generatePdf.ts:52`, `src/inngest/functions/invoices/retryFailedPdfs.ts:20`), signed PDF and request email (`src/inngest/functions/contracts/processSignedContract.ts:52` and line 219), nightly project analysis and requested analysis (`src/inngest/functions/ai/projectHealthAnalysis.ts:174`, `src/inngest/functions/ai/singleProjectHealthAnalysis.ts:136`). None is an additional Stripe listener. See `src/app/api/inngest/route.ts:16–33` for registration.

**Resend.** The route reads raw text and conditionally performs a custom signature comparison with a length check and timing-safe equality. It handles email.bounced, loops over recipients and uses parameterized pool inserts (`src/app/api/webhooks/resend/route.ts:24–98`). Align the handler with [Resend's verification contract](https://resend.com/docs/webhooks/verify-webhooks-requests) for message ID, timestamp and signature. Test configuration failure, delivery retry, repeated recipient and partial batch failure. Keep provider receipts separate from per-recipient suppression records. Module-level initialization is listed in B14. The contract worker creates the client inside steps at `src/inngest/functions/contracts/processSignedContract.ts:159`, lines 182 and 251.

## Documents, file storage and signing — B02–B04, B08, B11–B12

A public URL builder returns a location. Actual readability depends on bucket configuration. [Supabase bucket access rules](https://supabase.com/docs/guides/storage/buckets/fundamentals) distinguish public delivery from policies and signed downloads. No downloads were attempted. The five tracked `getPublicUrl` calls are listed below.

| Bucket and object | Creation and delivery evidence | Intended control |
|---|---|---|
| signatures, org/contract/signature.png | `src/app/(public)/sign/[token]/_components/signContract.ts:98–119` decodes drawn input, uploads with an admin client, and saves a public URL. `src/features/contracts/components/ContractPDF.tsx:168–172` and `src/features/contracts/components/AuditTrailCard.tsx:122–128` consume the image. | Keep the image private. Bound decoded bytes and dimensions, verify PNG content, and render from authorized bytes. |
| contracts-pdf, org/contract/signed-contract.pdf | `src/inngest/functions/contracts/processSignedContract.ts:57–75` checks organization, ID and signed status. Lines 121–153 upload and persist a public URL. Lines 173 and 202 deliver links. `src/features/contracts/components/AuditTrailCard.tsx:169–171` links to the saved URL. | Authorize retrieval for the intended parties. Preserve historical documents and avoid permanent delivery URLs. |
| invoices-pdf, org/invoice/invoice-number.pdf | `src/inngest/functions/invoices/generatePdf.ts:64–70` scopes the record. Lines 205–239 upload and save a public URL. `src/db/seed/setup-invoice-storage.ts:24–42` defines a public, PDF-only 10 MB bucket when creating it. Existing buckets are skipped. `src/features/invoices/components/InvoiceRow.tsx:486–488` and `src/features/invoices/components/InvoiceList.tsx:462–463` use the saved URL. | Make the protected delivery service the single source for UI, portal and email. Include legacy URL conversion and expiry tests. |
| org-assets, profile | `src/features/settings/server/profileActions.ts:11–13`, lines 55–95 apply a 3 MB limit and MIME list and save a public URL. | Confirm avatar visibility and removal semantics. |
| org-assets, logo and favicon | `src/features/settings/server/brandingActions.ts:43–46`, lines 93–151 use variant type lists, a 5 MB limit, SVG handling and a public URL. | Keep intentional public branding separate from private documents. Validate decoded image formats. |

**Invoice PDF route.** `src/app/api/invoices/[invoiceId]/pdf/route.ts:40–51` compares internal credentials using equal-length buffers and timing-safe equality. Lines 57–80 use a SYSTEM lookup or session context. Lines 88–118 combine organization and invoice ID and check client identity. Lines 124–174 redirect ready files, return 202 during processing, 503 on generation failure and separate missing/error responses. The redirect uses the saved URL. Check that the SYSTEM identity works under actual grants and that retries are independent of browser state. No application TTL is attached to the five public URLs.

**Project files.** The upload action verifies schema, client folder, project organization, non-owner/admin project membership, plan size and declared MIME. It normalizes the filename and builds an org/project/optional-folder/timestamp-name key, then requests a signed upload with provider-managed lifetime (`src/features/files/server/actions.ts:18–121`). The metadata schema accepts UUID references, a nonempty storage path and MIME string, positive size and an optional filename (`src/features/files/schemas.ts:47–69`). Version mutation and deletion use a scoped client (`src/features/files/server/mutations.ts:23–32`, lines 136–146). The project detail UI also uploads directly with a projects/project/name layout and submits the resulting path (`src/features/projects/project-detail/ProjectDetailPage.tsx:432–451`). Team and client storage inserts and read policy definitions appear in `supabase/rls-policies.sql:545–590` and lines 622–632.

Both download helpers sign **project-files** keys for **3,600 seconds** (`src/features/files/server/filesRouter.ts:160–175`, `src/features/portal/server/router.ts:34–43`). Portal calls include invoice URLs at lines 172 and 190 and version keys at lines 330–331. Keep download authorization tied to canonical stored asset/version IDs. Validate parent project, org, folder, current user and object metadata at issuance and finalization. Generate keys server-side with opaque components, reject separators and dot segments in display inputs, verify extension/content agreement and actual size, and choose an explicit business TTL for private reads.

**Signing lifecycle.** Owner/admin issuance uses a random UUID, stores its SHA-256 digest and sets a 30-day expiry. The event contains contractId and orgId. Voiding moves to expired (`src/features/contracts/server/router.ts:212–266` and lines 273–307). Storage uses a unique token column (`src/db/schema.ts:826–842`). The page looks up a digest through the direct DB import (`src/app/(public)/sign/[token]/page.tsx:14`, lines 55–58 and 117). The action rate-limits by IP, resolves a session-aware client, checks token, matching contract, sent/viewed status and expiry, and records hashed IP and user-agent metadata (`src/app/(public)/sign/[token]/_components/signContract.ts:35–93`). Signer email is submitted evidence. IP metadata and the email field alone do not establish identity. Single-use intent relies on terminal status. Specify one transactional transition from an eligible state, expiry and revocation checks, and one post-commit notification. Any change to the sign-in design needs owner approval.

The recorded evidence fields are signer name, signer email, contract ID and a timestamp sampled before the persisted signed time. Full document content is outside that field list. The UI performs a hexadecimal format check and then displays an integrity confirmation (`src/features/contracts/components/AuditTrailCard.tsx:64–65`, lines 154–157). The PDF job later renders the stored plain text, signer data, persisted timestamp, saved digest and image (`src/inngest/functions/contracts/processSignedContract.ts:92–106`). A functional acceptance test should reproduce the same document and timestamp across storage, UI and PDF from a frozen fixture. Label legacy evidence accurately. No cryptographic attack analysis or legal sufficiency assessment was performed.

## Authentication, routing and browser controls — B09, B10, B13, B18

- **Identity and active org.** `src/lib/trpc/init.ts:40–91` resolves a bearer or session token, a cached user and memberships. `src/lib/auth/getCachedUser.ts:35–69` uses Redis and falls back to Supabase user verification with a 55-second cache fill. `src/lib/auth/session.ts:14–47` resolves a user and matches the active org against memberships, falling back to a membership. `src/lib/auth/orgSwitcher.ts:15–23` sets HTTP-only, production Secure and SameSite Lax. `src/components/global/org-switcher/actions.ts:14–35` validates the target membership. Confirm revocation, stale-cache and dual-membership behavior together.
- **Login and recovery.** Main login length is 8–72. Signup and password update additionally require upper/lower case, digit and special character with confirmation (`src/features/auth/schemas.ts:30–34`, lines 54–70 and 101–109). Invite signup has 8–72 and confirmation (`src/features/client-auth/schemas.ts:7–25`, `src/features/clients/schemas.ts:32–48`). Login checks lockout, then email plus IP, records a failed login and clears on success (`src/features/auth/server/actions.ts:64–98`). Signup, reset, password update, OTP verification, resend and logout use Supabase at lines 137, 183, 218, 272, 311–318 and 368. No explicit Supabase MFA enrollment/challenge was identified in tracked source. OTP verification alone does not establish MFA. Provider enforcement is unknown. **Owner approval is required for any sign-in design change.**
- **Limiter behavior.** `src/lib/rateLimit.ts:4–28` defines login/OTP 5 per minute, signup 3 per minute, reset 3 per five minutes and signing 5 per ten minutes. Lines 32–68 implement a five-attempt threshold with 900-second counter and lock and return unlocked on Redis errors. Lines 75–92 define invite email 5/hour and token IP 10/hour. `src/lib/redis.ts:7–21` initializes lazily and throws on missing configuration. `src/lib/trpc/init.ts:137–156` propagates deliberate throttling but logs other limiter exceptions and continues. Mutation limit is 30 per minute at `src/lib/redis.ts:35–44`. Proxy initialization is conditional at `src/proxy.ts:37–63`. It uses IP 20/min for login, signup and auth API, then user 100/min for dashboard, tRPC and portal at lines 242–288. Those limit calls await the provider directly. Omitted limiter configuration skips the check, while a thrown provider error and an explicit denial have different paths. Specify and test failure semantics by endpoint.
- **Invitations.** Creation and resend use 32 random bytes, store SHA-256 digests and set 72-hour expiry. Reissue replaces the digest and revocation sets revoked (`src/features/clients/server/actions.ts:80–109`, lines 213–255 and 284–311). Onboarding uses the same lifetime (`src/features/onboarding/server/actions.ts:127–153`). The current URL points to client/auth. The separate invite/accept page reads the token and looks up the invitation (`src/app/(public)/invite/accept/page.tsx:16–36`). Reservation conditionally rate-limits by IP before an atomic pending-to-in_use transition for unexpired client invitations (`src/features/clients/server/queries.ts:129–161`, `supabase/migrations/phase7-token-reuse-prevention.sql:21–26`). Email checks, Auth integration, rollback, pool profile handling and RLS membership linkage are in `src/features/clients/server/actions.ts:363–391`, lines 501–595, 675–701 and 727–775. Test interrupted reservation recovery and ensure logs omit identity data by default. Treat Auth admin work and identity linking as owner-reviewed design decisions.
- **Proxy and domain resolution.** `src/proxy.ts:77–85` uses substring classification and lists localhost without the IPv4 loopback literal. Lines 128–152 query verified active domains for ID and slug using the Supabase client. Lines 195–203 clean a headers copy. The rewrite at lines 232–239 sets response metadata, and session handling at line 260 receives the original request. Lines 295–304 exclude Next static/image paths, favicon, webhooks and listed image extensions. `src/lib/supabase/middleware.ts:48–79` refreshes identity and redirects unauthenticated dashboard, update-password and portal requests. Test request header propagation separately from response headers. Keep domain lookup limited to verified routing fields and user authorization independent.
- **Callback and origin.** `src/app/api/auth/callback/route.ts:18–54` checks a leading single slash, exchanges the code, looks up user membership and constructs a redirect using the request origin. `src/app/api/auth/sync-org/route.ts:17–45` repairs the has_org cookie via GET and redirects to login, dashboard or onboarding. `src/app/api/trpc/[trpc]/route.ts:5–13` delegates GET and POST to the adapter. Confirm same-origin and canonical host enforcement in the framework and trusted proxy configuration, including redirects, credentialed mutations, custom domains and cookie repair. No live CSRF or redirect tests were run.
- **HTML and headers.** `next.config.ts:18–46` sets nosniff, strict-origin-when-cross-origin, frame DENY, HSTS, Permissions-Policy and CSP with self default and frame-ancestors none. The script directive includes unsafe-inline and unsafe-eval in both modes, styles allow inline, and connect-src varies by mode. Include object-src, base-uri, form-action and required payment frames in the report-only plan. The public page uses DOMPurify at `src/app/(public)/sign/[token]/page.tsx:142` before `src/app/(public)/sign/[token]/_components/SigningPageClient.tsx:200`. Other HTML renderers are `src/app/(dashboard)/contracts/[contractId]/_components/ContractDetailClient.tsx:131`, `src/features/contracts/components/ContractEditor.tsx:136–151` and `src/emails/AssetStatusEmail.tsx:82`. Route TipTap content, substituted values, stored HTML and email output through context-appropriate sanitization. Test rendered output independently of editor behavior.
- **Outbound calls.** Slack setup uses a URL and prefix constraint at `src/features/notifications/server/router.ts:111–121`. The test and worker call the saved destination at line 158 and `src/inngest/functions/notification-dispatch.ts:267`. Domain management uses a fixed provider host at `src/features/settings/server/organizationsRouter.ts:42`. Apply parsed HTTPS host and redirect policies at send time, limit time and response size and keep external images in PDF generation on approved storage origins. Prefer redacted structured logs for recipient and provider errors.

## Two-organization isolation matrix — B07, B17

The matrix records **declared controls**. Auth actions can additionally invoke the direct audit logger at `src/lib/authAudit.ts:38` via `src/features/auth/server/actions.ts:86`, lines 99, 152, 192, 223, 243 and 357. Status is registration or workflow state. It does not imply an authorization pass. Org scope identifies the selected context or resource relation. Individual SQL statements may use different predicates. “Membership” records the common context. It does not specify a narrower business entitlement. Helpers may enforce further rules. Per-resource and deployed-policy outcomes remain untested.

- **P** means protected tRPC context (`src/lib/trpc/init.ts:126–132`). **P + limit** adds mutation limiting. **S** means the server session helper. **OA** means owner or admin.
- **R** means explicit withRLS. **D** means createDrizzleClient, including calls in delegated queries and mutations. **Pool** denotes direct SQL. Storage refers to the Supabase client. The DB column records the main path, excluding routine session bootstrap.
- Query/mutation anchors include `src/features/projects/server/queries.ts:16`, `src/features/projects/server/mutations.ts:20`, `src/features/files/server/queries.ts:36`, `src/features/files/server/mutations.ts:23`, `src/features/invoices/server/queries.ts:16`, `src/features/invoices/server/mutations.ts:26`, `src/features/activity/server/queries.ts:22` and `src/features/analytics/server/queries.ts:25`. Portal resolution uses user/org and an email fallback with active-client verification at `src/features/portal/server/router.ts:56–124`. Project relations are checked at lines 239–243, 270–274 and 613–617. Onboarding uses `src/features/onboarding/server/queries.ts:10` and `src/features/onboarding/server/mutations.ts:28`, line 89.
- The actual composition root is `src/lib/trpc/root.ts:28–56`. There is no tracked `src/trpc/` tree. The label `customDomain` identifies the unmounted implementation for inventory only. No such namespace is registered.

### tRPC procedures

| Endpoint | File | Auth | Org scope | Role check | DB/RLS | Status |
|---|---|---|---|---|---|---|
| `activity.getActivityLogs` | `src/features/activity/server/router.ts:9` | P | Active org | Membership | D + cache | Mounted |
| `activity.byProject` | `src/features/activity/server/router.ts:25` | P | Active org | Membership | D + cache | Mounted |
| `activity.dashboard` | `src/features/activity/server/router.ts:41` | P | Active org | Membership | D + cache | Mounted |
| `activity.unreadCount` | `src/features/activity/server/router.ts:48` | P | Active org + user | Membership | R | Mounted |
| `activity.getNotifications` | `src/features/activity/server/router.ts:66` | P | Active org + user | Membership | R | Mounted |
| `activity.markRead` | `src/features/activity/server/router.ts:114` | P | Active org + user | Membership | R | Mounted |
| `activity.markAllRead` | `src/features/activity/server/router.ts:133` | P | Active org + user | Membership | R | Mounted |
| `analytics.getDashboardStats` | `src/features/analytics/server/router.ts:5` | P | Active org | Membership | D + cache | Mounted |
| `analytics.getRevenueChart` | `src/features/analytics/server/router.ts:9` | P | Active org | Membership | D + cache | Mounted |
| `auth.me` | `src/features/auth/server/router.ts:7` | P | Self | Membership | R | Mounted |
| `billing.createConnectLink` | `src/features/billing/server/router.ts:29` | P | Active org | OA | R | Mounted |
| `billing.getConnectStatus` | `src/features/billing/server/router.ts:118` | P | Active org | OA | R | Mounted |
| `billing.createPortalLink` | `src/features/billing/server/router.ts:158` | P | Active org | OA | R | Mounted |
| `clientNotes.list` | `src/features/clients/server/clientNotesRouter.ts:17` | P | Active org | Team (excludes guest) | R | Mounted |
| `clientNotes.create` | `src/features/clients/server/clientNotesRouter.ts:78` | P | Active org | Team (excludes guest) | R | Mounted |
| `clientNotes.update` | `src/features/clients/server/clientNotesRouter.ts:114` | P | Active org | Team (excludes guest) + member author | R | Mounted |
| `clientNotes.delete` | `src/features/clients/server/clientNotesRouter.ts:156` | P | Active org | Team (excludes guest) + member author | R | Mounted |
| `clientNotes.togglePin` | `src/features/clients/server/clientNotesRouter.ts:192` | P | Active org | OA | R | Mounted |
| `clients.getBootstrap` | `src/features/clients/server/router.ts:59` | P | Active org | Membership | R | Mounted |
| `clients.getClientProjects` | `src/features/clients/server/router.ts:261` | P | Active org | Membership | R | Mounted |
| `clients.getClientInvoices` | `src/features/clients/server/router.ts:284` | P | Active org | Membership | R | Mounted |
| `clients.getClientActivity` | `src/features/clients/server/router.ts:308` | P | Active org | Membership | R | Mounted |
| `clients.updateClient` | `src/features/clients/server/router.ts:332` | P | Active org | OA | R | Mounted |
| `clients.archiveClient` | `src/features/clients/server/router.ts:375` | P | Active org | OA | R | Mounted |
| `clients.unarchiveClient` | `src/features/clients/server/router.ts:411` | P | Active org | OA | R | Mounted |
| `clients.deleteClient` | `src/features/clients/server/router.ts:432` | P | Active org | OA | R | Mounted |
| `clients.getClientById` | `src/features/clients/server/router.ts:463` | P | Active org | Membership | R | Mounted |
| `clients.updateLifecycle` | `src/features/clients/server/router.ts:553` | P | Active org | OA | R | Mounted |
| `comments.byAssetId` | `src/features/comments/server/router.ts:11` | P | Context + asset | Membership | R | Mounted |
| `comments.createAnnotation` | `src/features/comments/server/router.ts:55` | P | Context + asset | Membership | R | Mounted |
| `comments.createReply` | `src/features/comments/server/router.ts:160` | P | Context + parent | Membership | R | Mounted |
| `comments.resolveAnnotation` | `src/features/comments/server/router.ts:244` | P | Context + comment | Non-client | R | Mounted |
| `comments.getAnnotationsForAsset` | `src/features/comments/server/router.ts:296` | P | Context + asset | Membership | R | Mounted |
| `contacts.getAll` | `src/features/contacts/server/router.ts:8` | P | Active org | Membership | R | Mounted |
| `contacts.create` | `src/features/contacts/server/router.ts:27` | P | Active org | Membership | R | Mounted |
| `contacts.update` | `src/features/contacts/server/router.ts:57` | P | Active org | Membership | R | Mounted |
| `contacts.delete` | `src/features/contacts/server/router.ts:92` | P | Active org | Membership | R | Mounted |
| `contracts.list` | `src/features/contracts/server/router.ts:49` | P | Active org | Membership | D | Mounted |
| `contracts.getById` | `src/features/contracts/server/router.ts:85` | P | Active org | Membership | D | Mounted |
| `contracts.create` | `src/features/contracts/server/router.ts:110` | P + limit | Active org | OA | D | Mounted |
| `contracts.update` | `src/features/contracts/server/router.ts:161` | P + limit | Active org | OA | D | Mounted |
| `contracts.sendToClient` | `src/features/contracts/server/router.ts:212` | P + limit | Active org | OA | D | Mounted |
| `contracts.voidContract` | `src/features/contracts/server/router.ts:273` | P + limit | Active org | OA | D | Mounted |
| `dashboard.getMetrics` | `src/features/dashboard/server/router.ts:37` | P | Active org | Membership | R | Mounted |
| `dashboard.getRecentProjects` | `src/features/dashboard/server/router.ts:132` | P | Active org | Membership | R | Mounted |
| `dashboard.getRecentActivity` | `src/features/dashboard/server/router.ts:163` | P | Active org | Membership | R | Mounted |
| `files.list` | `src/features/files/server/filesRouter.ts:13` | P | Active org | Membership | D helper | Mounted |
| `files.versions` | `src/features/files/server/filesRouter.ts:44` | P | Active org | Membership | D helper | Mounted |
| `files.create` | `src/features/files/server/filesRouter.ts:57` | P + limit | Active org | Membership | D helper | Mounted |
| `files.delete` | `src/features/files/server/filesRouter.ts:74` | P + limit | Active org | Membership | D + Storage | Mounted |
| `files.getFolders` | `src/features/files/server/filesRouter.ts:122` | P | Active org | Membership | D helper | Mounted |
| `files.getSignedDownloadUrl` | `src/features/files/server/filesRouter.ts:160` | P | Context + storage object | Membership | Storage | Mounted |
| `file.getAssets` | `src/features/files/server/router.ts:8` | P | Active org | Via delegate | files.list | Mounted alias |
| `file.getVersionHistory` | `src/features/files/server/router.ts:23` | P | Active org | Via delegate | files.versions | Mounted alias |
| `file.getFolders` | `src/features/files/server/router.ts:30` | P | Active org | Via delegate | files.getFolders | Mounted alias |
| `file.getSignedDownloadUrl` | `src/features/files/server/router.ts:42` | P | Active org | Via delegate | files.getSignedDownloadUrl | Mounted alias |
| `file.getAssetById` | `src/features/files/server/router.ts:54` | P | Active org | Membership | D | Mounted |
| `file.deleteAsset` | `src/features/files/server/router.ts:79` | P | Active org | Via delegate | files.delete | Mounted alias |
| `invoices.list` | `src/features/invoices/server/invoicesRouter.ts:19` | P | Active org | Client branch | D helper | Mounted |
| `invoices.byId` | `src/features/invoices/server/invoicesRouter.ts:51` | P | Active org | Client branch | D helper | Mounted |
| `invoices.create` | `src/features/invoices/server/invoicesRouter.ts:90` | P + limit | Active org | OA | D helper | Mounted |
| `invoices.update` | `src/features/invoices/server/invoicesRouter.ts:112` | P + limit | Active org | OA | D helper | Mounted |
| `invoices.delete` | `src/features/invoices/server/invoicesRouter.ts:132` | P + limit | Active org | OA | D helper | Mounted |
| `invoices.getProjectFinancials` | `src/features/invoices/server/invoicesRouter.ts:151` | P | Active org | Membership | D helper | Mounted |
| `invoices.regeneratePdf` | `src/features/invoices/server/invoicesRouter.ts:169` | P + limit | Active org | OA | D + job | Mounted |
| `invoice.getAll` | `src/features/invoices/server/router.ts:10` | P | Active org | Via delegate | invoices.list | Mounted alias |
| `invoice.getById` | `src/features/invoices/server/router.ts:24` | P | Active org | Via delegate | invoices.byId | Mounted alias |
| `invoice.getByProject` | `src/features/invoices/server/router.ts:31` | P | Active org | Via delegate | invoices.list | Mounted alias |
| `invoice.getProjectFinancials` | `src/features/invoices/server/router.ts:39` | P | Active org | Via delegate | invoices.getProjectFinancials | Mounted alias |
| `notifications.getPreferences` | `src/features/notifications/server/router.ts:35` | P | Active org + user | Membership | R | Mounted |
| `notifications.updatePreferences` | `src/features/notifications/server/router.ts:70` | P | Active org + user | Membership | R | Mounted |
| `notifications.updateSlackWebhook` | `src/features/notifications/server/router.ts:111` | P | Active org | OA | D | Mounted |
| `notifications.testSlackWebhook` | `src/features/notifications/server/router.ts:141` | P | Active org | OA | D | Mounted |
| `notifications.getSlackStatus` | `src/features/notifications/server/router.ts:196` | P | Active org | Membership | D | Mounted |
| `customDomain.addCustomDomain` | `src/features/organizations/server/router.ts:124` | P | Active org | OA | R | Unmounted |
| `customDomain.checkDomainStatus` | `src/features/organizations/server/router.ts:225` | P | Active org | OA | R | Unmounted |
| `customDomain.removeCustomDomain` | `src/features/organizations/server/router.ts:302` | P | Active org | OA | R | Unmounted |
| `customDomain.getDomainSettings` | `src/features/organizations/server/router.ts:352` | P | Active org | OA | R | Unmounted |
| `portal.orgBranding` | `src/features/portal/server/router.ts:129` | P | Org + client | Active client | Pool → R | Mounted |
| `portal.activeProjects` | `src/features/portal/server/router.ts:142` | P | Org + client | Active client | Pool → R | Mounted |
| `portal.openInvoices` | `src/features/portal/server/router.ts:157` | P | Org + client | Active client | Pool → R | Mounted |
| `portal.allInvoices` | `src/features/portal/server/router.ts:178` | P | Org + client | Active client | Pool → R | Mounted |
| `portal.recentActivity` | `src/features/portal/server/router.ts:196` | P | Org + client | Active client | Pool → R | Mounted |
| `portal.projectById` | `src/features/portal/server/router.ts:231` | P | Org + client → project | Active client | Pool → R | Mounted |
| `portal.projectAssets` | `src/features/portal/server/router.ts:262` | P | Org + client → project | Active client | Pool → R | Mounted |
| `portal.createPaymentIntent` | `src/features/portal/server/router.ts:451` | P | Org + client → invoice | Active client | Pool → R | Mounted |
| `portal.bulkApproveForProject` | `src/features/portal/server/router.ts:604` | P | Org + client → project | Active client | Pool → R | Mounted |
| `milestones.list` | `src/features/projects/server/milestonesRouter.ts:23` | P | Active org | Membership | R | Mounted |
| `milestones.create` | `src/features/projects/server/milestonesRouter.ts:41` | P | Active org | Non-client | R | Mounted |
| `milestones.updateStatus` | `src/features/projects/server/milestonesRouter.ts:68` | P | Active org | Non-client | R | Mounted |
| `milestones.update` | `src/features/projects/server/milestonesRouter.ts:91` | P | Active org | Non-client | R | Mounted |
| `milestones.updateSubTasks` | `src/features/projects/server/milestonesRouter.ts:110` | P | Active org | Non-client | R | Mounted |
| `milestones.reorder` | `src/features/projects/server/milestonesRouter.ts:128` | P | Active org | Non-client | R | Mounted |
| `milestones.delete` | `src/features/projects/server/milestonesRouter.ts:153` | P | Active org | Non-client | R | Mounted |
| `projectNotes.get` | `src/features/projects/server/projectNotesRouter.ts:14` | P | Active org | Non-client | R | Mounted |
| `projectNotes.upsert` | `src/features/projects/server/projectNotesRouter.ts:39` | P | Active org | Non-client | R | Mounted |
| `projects.list` | `src/features/projects/server/projectsRouter.ts:13` | P | Active org | Membership | D helper | Mounted |
| `projects.byId` | `src/features/projects/server/projectsRouter.ts:42` | P | Active org | Membership | D helper | Mounted |
| `projects.create` | `src/features/projects/server/projectsRouter.ts:63` | P + limit | Active org | Non-client | D helper | Mounted |
| `projects.update` | `src/features/projects/server/projectsRouter.ts:82` | P + limit | Active org | Non-client | D helper | Mounted |
| `projects.delete` | `src/features/projects/server/projectsRouter.ts:106` | P + limit | Active org | Excludes member/client | D helper | Mounted |
| `projects.archive` | `src/features/projects/server/projectsRouter.ts:126` | P | Active org | Excludes member/client | D helper | Mounted |
| `projects.inviteMember` | `src/features/projects/server/projectsRouter.ts:149` | P | Active org | Excludes member/client | D helper | Mounted |
| `projects.getHealthSummaries` | `src/features/projects/server/projectsRouter.ts:183` | P | Active org | Membership | R | Mounted |
| `projects.triggerHealthAnalysis` | `src/features/projects/server/projectsRouter.ts:253` | P + limit | Active org | Non-client | R | Mounted |
| `project.create` | `src/features/projects/server/router.ts:10` | P | Active org | Via delegate | projects.create | Mounted alias |
| `project.getAll` | `src/features/projects/server/router.ts:17` | P | Active org | Via delegate | projects.list | Mounted alias |
| `project.getBootstrap` | `src/features/projects/server/router.ts:39` | P | Active org | Via delegate | R + projects.list | Mounted alias |
| `project.getById` | `src/features/projects/server/router.ts:77` | P | Active org | Via delegate | projects.byId | Mounted alias |
| `project.delete` | `src/features/projects/server/router.ts:84` | P | Active org | Via delegate | projects.delete | Mounted alias |
| `organizations.addEmailDomain` | `src/features/settings/server/organizationsRouter.ts:80` | P | Active org | Membership | R | Mounted |
| `organizations.verifyEmailDomain` | `src/features/settings/server/organizationsRouter.ts:115` | P | Active org | Membership | R | Mounted |
| `organizations.removeEmailDomain` | `src/features/settings/server/organizationsRouter.ts:180` | P | Active org | Membership | R | Mounted |
| `organizations.updateBranding` | `src/features/settings/server/organizationsRouter.ts:233` | P | Active org | Membership | R | Mounted |
| `organizations.getEmailDomainStatus` | `src/features/settings/server/organizationsRouter.ts:264` | P | Active org | Membership | R | Mounted |
| `organizations.updateBusiness` | `src/features/settings/server/organizationsRouter.ts:308` | P | Active org | OA | R | Mounted |

### Server actions

| Endpoint | File | Auth | Org scope | Role check | DB/RLS | Status |
|---|---|---|---|---|---|---|
| `signContractAction` | `src/app/(public)/sign/[token]/_components/signContract.ts:32` | Token + D session | Contract record | Signer state | D + admin storage | Link flow |
| `switchOrgAction` | `src/components/global/org-switcher/actions.ts:14` | tRPC context | Target membership | Target role redirect | Membership + cookie | Declared |
| `loginAction` | `src/features/auth/server/actions.ts:51` | Auth flow | Account | Identity flow | Supabase Auth + limiter | Declared |
| `signupAction` | `src/features/auth/server/actions.ts:117` | Auth flow | Account | Identity flow | Supabase Auth + limiter | Declared |
| `resetPasswordAction` | `src/features/auth/server/actions.ts:163` | Auth flow | Account | Identity flow | Supabase Auth + limiter | Declared |
| `updatePasswordAction` | `src/features/auth/server/actions.ts:203` | Auth session | Self | Self | Supabase Auth | Declared |
| `verifyOtpAction` | `src/features/auth/server/actions.ts:252` | Auth flow | Account | Identity flow | Supabase Auth + limiter | Declared |
| `resendOtpAction` | `src/features/auth/server/actions.ts:289` | Auth flow | Account | Identity flow | Supabase Auth + limiter | Declared |
| `logoutAction` | `src/features/auth/server/actions.ts:330` | Auth session | Self | Self | Supabase Auth | Declared |
| `inviteClientAction` | `src/features/clients/server/actions.ts:80` | S | Active org | OA | R | Declared |
| `resendInviteAction` | `src/features/clients/server/actions.ts:213` | S | Active org | OA | R | Declared |
| `revokeInviteAction` | `src/features/clients/server/actions.ts:284` | S | Active org | OA | R | Declared |
| `acceptInviteSignUpAction` | `src/features/clients/server/actions.ts:343` | Invite + Auth | Invite org + email | Client onboarding | Pool + admin + R | Declared |
| `acceptInviteSignInAction` | `src/features/clients/server/actions.ts:655` | Invite + Auth | Invite org + email | Client onboarding | Pool + R | Declared |
| `createCommentAction` | `src/features/comments/server/actions.ts:140` | S | Org → asset/project | Client branch | R | Declared |
| `editCommentAction` | `src/features/comments/server/actions.ts:236` | S | Context + comment | Author | R | Declared |
| `deleteCommentAction` | `src/features/comments/server/actions.ts:265` | S | Context + comment | OA | R | Declared |
| `getUploadToken` | `src/features/files/server/actions.ts:18` | S | Org → project/folder | OA or project member, client folder | R + Storage | Declared |
| `createFileVersion` | `src/features/files/server/actions.ts:147` | S | Org + project | Membership | D helper | Declared |
| `deleteAssetAction` | `src/features/files/server/actions.ts:183` | S | Org + project | Membership | D helper | Declared |
| `createInvoice` | `src/features/invoices/server/actions.ts:39` | S | Active org | OA | R + D helper | Declared |
| `updateInvoice` | `src/features/invoices/server/actions.ts:139` | S | Active org | OA | R + D helper | Declared |
| `updateInvoiceStatus` | `src/features/invoices/server/actions.ts:229` | S | Active org | OA | R + D helper | Declared |
| `bulkUpdateInvoiceStatus` | `src/features/invoices/server/actions.ts:285` | Per item | Via status action | OA per item | Via status action | Declared |
| `deleteInvoices` | `src/features/invoices/server/actions.ts:310` | S | Active org | OA | D helper | Declared |
| `createOrganizationAction` | `src/features/onboarding/server/actions.ts:23` | Auth user | New org | Creator | R + admin Auth | Declared |
| `onboardClientAction` | `src/features/onboarding/server/actions.ts:97` | Auth user | Resolved membership | Membership | R | Declared |
| `handleSignOut` | `src/features/portal/components/ClientHeader.tsx:21` | Auth session | Self | Self | Supabase Auth | Declared |
| `updateAssetStatusAction` | `src/features/portal/server/actions.ts:16` | S | Org → project/asset | Preview membership or client | R | Declared |
| `createProjectAction` | `src/features/projects/server/actions.ts:34` | S | Active org | Non-client | D helper | Declared |
| `updateProjectAction` | `src/features/projects/server/actions.ts:72` | S | Active org | Non-client, member status limits | D helper | Declared |
| `deleteProjectAction` | `src/features/projects/server/actions.ts:123` | S | Active org | Excludes member/client | D helper | Declared |
| `revalidateMilestones` | `src/features/projects/server/actions.ts:145` | Cache action | Tag inputs | Cache operation | Next cache | Cache only |
| `revalidateFiles` | `src/features/projects/server/actions.ts:150` | Cache action | Tag inputs | Cache operation | Next cache | Cache only |
| `revalidateProjectNotes` | `src/features/projects/server/actions.ts:155` | Cache action | Tag inputs | Cache operation | Next cache | Cache only |
| `revalidateAssetApproval` | `src/features/projects/server/actions.ts:160` | Cache action | Tag inputs | Cache operation | Next cache | Cache only |
| `generateProjectPdf` | `src/features/projects/server/reportActions.ts:35` | S | Context + report data | Non-client | Render / delivery | Declared |
| `sendReportToClient` | `src/features/projects/server/reportActions.ts:204` | S | Context + report data | Non-client | Render / delivery | Declared |
| `updateBrandingAction` | `src/features/settings/server/brandingActions.ts:50` | S | Active org | Membership | R | Declared |
| `uploadLogoAction` | `src/features/settings/server/brandingActions.ts:89` | S | Active org | Membership | R + Storage | Declared |
| `removeLogoAction` | `src/features/settings/server/brandingActions.ts:167` | S | Active org | Membership | R | Declared |
| `updateProfileAction` | `src/features/settings/server/profileActions.ts:20` | S | Self | Self | R | Declared |
| `uploadAvatarAction` | `src/features/settings/server/profileActions.ts:55` | S | Self | Self | R + Storage | Declared |
| `removeAvatarAction` | `src/features/settings/server/profileActions.ts:112` | S | Self | Self | R | Declared |
| `revalidateTagAction` | `src/lib/actions.ts:9` | Cache action | Tag inputs | Cache operation | Next cache | Cache only |

### HTTP routes

| Endpoint | File | Auth | Org scope | Role check | DB/RLS | Status |
|---|---|---|---|---|---|---|
| `GET /api/auth/callback` | `src/app/api/auth/callback/route.ts:18` | Code exchange | User membership | Membership lookup | R + cookie | Exported |
| `GET /api/auth/sync-org` | `src/app/api/auth/sync-org/route.ts:17` | Auth user | User membership | Membership lookup | R + cookie | Exported |
| `GET /api/health` | `src/app/api/health/route.ts:4` | Health probe | System | Service health | Redis | Exported |
| `GET /api/inngest` | `src/app/api/inngest/route.ts:16` | Inngest adapter | Job-specific | Worker | Per job | Exported |
| `POST /api/inngest` | `src/app/api/inngest/route.ts:16` | Inngest adapter | Job-specific | Worker | Per job | Exported |
| `PUT /api/inngest` | `src/app/api/inngest/route.ts:16` | Inngest adapter | Job-specific | Worker | Per job | Exported |
| `GET /api/invoices/[invoiceId]/pdf` | `src/app/api/invoices/[invoiceId]/pdf/route.ts:28` | S or internal | Org + invoice | Client ownership / internal | R | Exported |
| `GET /api/trpc/[trpc]` | `src/app/api/trpc/[trpc]/route.ts:13` | tRPC context | Per procedure | Per procedure | Per procedure | Exported |
| `POST /api/trpc/[trpc]` | `src/app/api/trpc/[trpc]/route.ts:13` | tRPC context | Per procedure | Per procedure | Per procedure | Exported |
| `POST /api/webhooks/resend` | `src/app/api/webhooks/resend/route.ts:24` | Provider handler | Bounce registry | Provider | Pool | Exported |

## Database and policy inventory — B07, B11, B16

`src/db/createDrizzleClient.ts:63–85` runs a transaction with the authenticated role, current org, current user and JWT claims. UUID users supply a subject. SYSTEM is a bootstrap label. `src/lib/auth/getOrgMemberships.ts:10–25` scopes the bootstrap membership query by user. The proxied client uses explicit context or session resolution (`src/db/createDrizzleClient.ts:141–169`). Treat application predicates, transaction role, JWT subject, grants and policy definitions as separate controls. Verify both plain queries and transactions with the actual test role.

**Direct access inventory.** `src/db/index.ts:6–10` documents the raw client as restricted. Direct imports occur in the signing page at `src/app/(public)/sign/[token]/page.tsx:14`, auth audit at `src/lib/authAudit.ts:2` and line 38, notification helper at `src/lib/notifications/server.tsx:14`, notification worker at `src/inngest/functions/notification-dispatch.ts:19`, Stripe workers at `src/inngest/functions/stripe/handleAccountUpdated.ts:8`, `src/inngest/functions/stripe/handlePaymentSucceeded.ts:6`, `src/inngest/functions/stripe/handlePaymentFailed.ts:6`, contract and invoice workers at `src/inngest/functions/contracts/processSignedContract.ts:21`, `src/inngest/functions/invoices/generatePdf.ts:20`, and analysis jobs at `src/inngest/functions/ai/projectHealthAnalysis.ts:17` and `src/inngest/functions/ai/singleProjectHealthAnalysis.ts:7`. Pool imports are `src/features/clients/server/actions.ts:25`, `src/features/clients/server/queries.ts:6`, `src/features/portal/server/router.ts:7` and `src/app/api/webhooks/resend/route.ts:3`. Admin SDK calls are for onboarding, invitation Auth, signature upload, both PDF workers and realtime dispatch (`src/features/onboarding/server/actions.ts:69`, `src/features/clients/server/actions.ts:388`, `src/app/(public)/sign/[token]/_components/signContract.ts:103`, `src/inngest/functions/contracts/processSignedContract.ts:123`, `src/inngest/functions/invoices/generatePdf.ts:208`, `src/inngest/functions/notification-dispatch.ts:198`). These are import and call sites. Effective DB privileges depend on deployment. Keep privileged operations scoped, audited and separated from request handlers.

**SQL sources.** The table indexes 27 application tables and storage.objects. Each policy operation is followed by its declaration line. The 46 base and 12 supplemental declarations under Supabase include replacements. No CREATE POLICY statements were found under Drizzle. Four additional storage policies are in the org-assets script. A dash means no matching declaration was located in this source set. It makes no claim about live grants. Reconcile application tables and global reference data separately.

The base organization read predicate references owner or membership (`supabase/rls-policies.sql:79–88`). No literal USING (true) or explicit TO anon was found in the two requested SQL trees. Activity insert uses WITH CHECK (true) at `supabase/rls-policies.sql:436–438`. Verify intended writer grants and the limited public domain lookup contract. Review drop/recreate ordering at `supabase/rls-policies.sql:622–624`, `supabase/migrations/phase5-security-hardening.sql:18–142`, `supabase/migrations/phase8-fix-rls-auth-users.sql:13–35`, `supabase/migrations/phase9-fix-user-insert-policy.sql:25`, `supabase/migrations/phase10-client-portal-rls.sql:9–26` and `src/db/migrations/setup-org-assets-storage.sql:40–46`. Phase 7 is invitation state and indexing.

| Table | Create table | Enable RLS | Policy declarations by file and operation |
|---|---|---|---|
| `activity_logs` | `drizzle/0000_rare_klaw.sql:12` | `drizzle/0000_rare_klaw.sql:22`<br>`supabase/rls-policies.sql:34` | `supabase/rls-policies.sql` SELECT 421, INSERT 436 |
| `assets` | `drizzle/0000_rare_klaw.sql:23` | `drizzle/0000_rare_klaw.sql:38`<br>`supabase/rls-policies.sql:29` | `supabase/rls-policies.sql` SELECT 350, INSERT 357, UPDATE 364 |
| `auth_events` | `drizzle/0017_auth_events.sql:15`<br>`drizzle/0017_pale_microbe.sql:2` | `drizzle/0017_auth_events.sql:30`<br>`drizzle/0017_pale_microbe.sql:13` | — |
| `bounced_emails` | `drizzle/0020_swift_doctor_doom.sql:1` | `drizzle/0020_swift_doctor_doom.sql:10` | — |
| `client_notes` | `drizzle/0007_add_client_notes_and_lifecycle.sql:2` | `drizzle/0007_add_client_notes_and_lifecycle.sql:13` | — |
| `clients` | `drizzle/0000_rare_klaw.sql:39` | `drizzle/0000_rare_klaw.sql:50`<br>`supabase/rls-policies.sql:24` | `supabase/migrations/phase5-security-hardening.sql` SELECT 142<br>`supabase/migrations/phase8-fix-rls-auth-users.sql` UPDATE 15<br>`supabase/rls-policies.sql` SELECT 222, ALL 236, UPDATE 248 |
| `comments` | `drizzle/0000_rare_klaw.sql:51` | `drizzle/0000_rare_klaw.sql:65`<br>`supabase/rls-policies.sql:31` | `supabase/rls-policies.sql` SELECT 404, INSERT 411 |
| `contacts` | `drizzle/0019_flat_millenium_guard.sql:2` | `drizzle/0019_flat_millenium_guard.sql:15` | — |
| `contracts` | `drizzle/0000_rare_klaw.sql:66` | `drizzle/0000_rare_klaw.sql:78`<br>`drizzle/0011_contracts_esigning.sql:84`<br>`supabase/rls-policies.sql:38` | `supabase/rls-policies.sql` SELECT 512 |
| `csat_responses` | `drizzle/0000_rare_klaw.sql:79` | `drizzle/0000_rare_klaw.sql:88`<br>`supabase/rls-policies.sql:39` | `supabase/rls-policies.sql` SELECT 523 |
| `file_versions` | `drizzle/0000_rare_klaw.sql:89` | `drizzle/0000_rare_klaw.sql:100`<br>`supabase/rls-policies.sql:30` | `supabase/migrations/phase10-client-portal-rls.sql` INSERT 13, INSERT 26<br>`supabase/rls-policies.sql` SELECT 371, INSERT 378 |
| `folders` | `drizzle/0000_rare_klaw.sql:101` | `drizzle/0000_rare_klaw.sql:110`<br>`supabase/rls-policies.sql:28` | `supabase/rls-policies.sql` ALL 385 |
| `invitations` | `drizzle/0000_rare_klaw.sql:111` | `drizzle/0000_rare_klaw.sql:124`<br>`supabase/rls-policies.sql:36` | `supabase/migrations/phase8-fix-rls-auth-users.sql` UPDATE 35<br>`supabase/rls-policies.sql` SELECT 456, INSERT 468, UPDATE 480 |
| `invoice_line_items` | `drizzle/0000_rare_klaw.sql:125` | `drizzle/0000_rare_klaw.sql:133`<br>`supabase/rls-policies.sql:33` | `supabase/rls-policies.sql` SELECT 322, ALL 332 |
| `invoices` | `drizzle/0000_rare_klaw.sql:134` | `drizzle/0000_rare_klaw.sql:152`<br>`supabase/rls-policies.sql:32` | `supabase/migrations/phase5-security-hardening.sql` SELECT 78, INSERT 104, UPDATE 115, DELETE 126<br>`supabase/rls-policies.sql` SELECT 267, INSERT 287, UPDATE 299, DELETE 310 |
| `milestones` | `drizzle/0000_rare_klaw.sql:153` | `drizzle/0000_rare_klaw.sql:164`<br>`supabase/rls-policies.sql:26` | `supabase/rls-policies.sql` ALL 392 |
| `notification_preferences` | `drizzle/0014_loving_nemesis.sql:1` | `drizzle/0014_loving_nemesis.sql:10` | — |
| `notifications` | `drizzle/0000_rare_klaw.sql:165` | `drizzle/0000_rare_klaw.sql:177`<br>`supabase/rls-policies.sql:35` | `supabase/rls-policies.sql` SELECT 446, UPDATE 451 |
| `org_memberships` | `drizzle/0000_rare_klaw.sql:178` | `drizzle/0000_rare_klaw.sql:186`<br>`supabase/rls-policies.sql:23` | `supabase/rls-policies.sql` SELECT 57, INSERT 62, INSERT 67 |
| `organizations` | `drizzle/0000_rare_klaw.sql:187` | `drizzle/0000_rare_klaw.sql:205`<br>`supabase/rls-policies.sql:22` | `supabase/rls-policies.sql` SELECT 79, INSERT 91, UPDATE 96 |
| `plan_limits` | `drizzle/0002_sharp_falcon.sql:1` | — | — |
| `project_health` | `drizzle/0013_cooing_marvex.sql:1` | `drizzle/0013_cooing_marvex.sql:17` | — |
| `project_members` | `drizzle/0000_rare_klaw.sql:206` | `drizzle/0000_rare_klaw.sql:213`<br>`supabase/rls-policies.sql:27` | `supabase/rls-policies.sql` SELECT 191, ALL 204 |
| `project_notes` | `drizzle/0006_medical_black_tom.sql:3` | `drizzle/0006_medical_black_tom.sql:12` | — |
| `projects` | `drizzle/0000_rare_klaw.sql:214` | `drizzle/0000_rare_klaw.sql:230`<br>`supabase/rls-policies.sql:25` | `supabase/migrations/phase5-security-hardening.sql` INSERT 21, SELECT 37<br>`supabase/rls-policies.sql` SELECT 107, INSERT 147, UPDATE 159 |
| `share_links` | `drizzle/0000_rare_klaw.sql:231` | `drizzle/0000_rare_klaw.sql:243`<br>`supabase/rls-policies.sql:37` | `supabase/rls-policies.sql` SELECT 495, INSERT 500 |
| `storage.objects` | — | — | `src/db/migrations/setup-org-assets-storage.sql` SELECT 46, INSERT 54, UPDATE 72, DELETE 96<br>`supabase/rls-policies.sql` SELECT 545, INSERT 556, INSERT 579, SELECT 624 |
| `users` | `drizzle/0000_rare_klaw.sql:244` | `drizzle/0000_rare_klaw.sql:253`<br>`supabase/rls-policies.sql:21` | `supabase/migrations/phase9-fix-user-insert-policy.sql` INSERT 25<br>`supabase/rls-policies.sql` SELECT 47, UPDATE 52 |

## Lint and architecture — B15–B17

This worktree lacked dependencies. I exported the exact tracked source, package manifest, TypeScript and ESLint configuration and heavy wrapper from HEAD into a temporary directory, linked the installed dependencies of a sibling worktree with matching package manifest, lockfile and ESLint configuration and ran `scripts/agent/heavy.sh bunx eslint src --format json` there. Exit 1, **271 errors and 245 warnings**. The **42** errors under `boundaries/element-types` affect **10** files. The temporary JSON, source snapshot and temporary dependency link were removed. ESLint configuration lives at `eslint.config.mjs:18–45`. The physical root `src/lib/trpc/root.ts` is classified as lib. The config's trpc pattern is `src/trpc/**`.

| From → to | Total | Files and lines |
|---|---|---|
| app → inngest | 11 | `src/app/(public)/sign/[token]/_components/signContract.ts:20`<br>`src/app/api/inngest/route.ts:2,3,4,5,6,8,9,11,13,14` |
| db → lib | 1 | `src/db/seed/setup-invoice-storage.ts:12` |
| features → app | 4 | `src/features/contacts/components/ContactsPageClient.tsx:27`<br>`src/features/dashboard/components/DashboardPageClient.tsx:38`<br>`src/features/invoices/components/InvoicesPageClient.tsx:18`<br>`src/features/reports/components/ReportsPageClient.tsx:32` |
| lib → inngest | 1 | `src/lib/notifications/server.tsx:24` |
| lib → features | 25 | `src/lib/notifications/server.tsx:25`<br>`src/lib/realtimeProvider.tsx:6,7,8`<br>`src/lib/trpc/root.ts:2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,20,21,22,25,26` |

The three-file import cycle is confirmed statically. `src/db/createDrizzleClient.ts:144` dynamically imports `src/lib/auth/session.ts`, whose line 3 imports `src/lib/auth/getOrgMemberships.ts`, whose line 2 imports the DB module. This is a dynamic edge and two static edges. No runtime initialization failure was tested.

### Files above 400 logical lines

Counted with splitlines across DB, lib, Inngest, API, feature server modules, signing pages and the reviewed security, onboarding, settings, billing, portal, invoice, project, upload and client feature trees. UI files are included to distinguish large view components from server files.

| File | Lines |
|---|---|
| `src/db/schema.ts` | 968 |
| `src/features/projects/project-detail/ProjectDetailPage.tsx` | 931 |
| `src/features/invoices/components/InvoiceBuilder.tsx` | 892 |
| `src/features/clients/server/actions.ts` | 822 |
| `src/features/clients/components/AddClientModal.tsx` | 742 |
| `src/features/portal/server/router.ts` | 728 |
| `src/features/invoices/components/InvoiceList.tsx` | 683 |
| `src/features/organizations/components/CustomDomainSettings.tsx` | 667 |
| `src/features/projects/components/createProject/CreateProjectForm.tsx` | 642 |
| `src/features/settings/components/BrandingSettings.tsx` | 639 |
| `src/features/projects/project-detail/components/v3/MilestoneCommandPanel.tsx` | 624 |
| `src/features/clients/server/router.ts` | 595 |
| `src/features/portal/components/PortalAssetList.tsx` | 573 |
| `src/features/portal/components/SlideToApprove.tsx` | 561 |
| `src/features/portal/proofing/ProofingCanvas.tsx` | 558 |
| `src/features/invoices/components/InvoiceRow.tsx` | 557 |
| `src/features/projects/server/cache.ts` | 548 |
| `src/features/projects/components/ProjectsHeader.tsx` | 527 |
| `src/features/projects/components/project-card/ProjectCard.ui.tsx` | 513 |
| `src/features/clients/client-detail/intelligence/NotesFeedSection.tsx` | 499 |
| `src/features/projects/project-detail/components/v3/ProjectRightPanel.tsx` | 451 |
| `src/features/clients/client-detail/ClientDetailPage.tsx` | 434 |
| `src/features/onboarding/components/CreateOrgForm.tsx` | 425 |
| `src/features/clients/components/ClientDetailSheet.tsx` | 415 |
| `src/features/clients/components/ClientsGrid.tsx` | 408 |
| `src/features/projects/presence/PresenceAvatars.tsx` | 406 |
| `src/features/portal/proofing/AnnotationPopover.tsx` | 402 |

## Ordered Phase 2 work

| Order | Ownership and dependencies | Exit evidence |
|---|---|---|
| 1 | Independent planning and test fixtures. Freeze the role matrix, payment state machine, account model, private object format and signing snapshot. Check external webhook ownership and bucket settings with the deployment owner. | Product decisions, synthetic fixtures and test expectations recorded. Owner review reserved for sign-in changes. |
| 2 | One DB owner serializes `src/db/`, `drizzle/` and Supabase SQL. First reconcile schema and role grants, then receipt uniqueness and transition records, then document references and signing evidence. Sequence migration IDs and snapshots centrally. | Policy manifest, reviewed schema changes, rollback and legacy document plan, isolated DB test results. No production rollout implied. |
| 3 | One dependency owner handles `package.json` and lockfile only if required. Independent teams can write adapter fixtures with existing libraries during step 2. | No competing dependency edits. Confirm package compatibility before integrating. |
| 4 | Payments after receipt contract. Implement verified ingress, reconcile Connect creation/reuse, apply atomic transitions and idempotent notifications. Resend can proceed separately with its own fixtures. | Provider fixtures process once, preserve terminal states and report durable failures. |
| 5 | Private storage after key format. Consolidate uploads and downloads, complete invoice and contract document migration, then fix signing delivery and evidence lifecycle. Coordinate the portal router with payments. | Authorized file delivery, expiry behavior, matching mail/UI link, atomic signing and repeatable PDF evidence. |
| 6 | In parallel with steps 4–5, isolate tenant services, role guards and cache scoping by feature. Assign proxy and session ownership separately. Stage CSP, HTML sanitization, outbound policies, limiter behavior and operational safeguards. | Two-org suite, allowed origin and domain tests, HTML fixtures and report-only CSP review. Preserve sign-in experience pending owner approval. |
| 7 | Integration owner sequences shared router, worker registration and DB imports, reruns tests and wrapped lint, and compares against this baseline. | Record unresolved deployment evidence and release decisions. No overlapping edits to shared paths. |

**Two-org acceptance contract for the later isolated test environment.** Use synthetic organizations A and B, a different owner/admin/member/client in each, one dual member with different roles, a project member and a nonparticipant. Define expected sets per active org and client. Exercise each mounted row above for permitted results, denied operations and absence of unintended side effects. Cover list, detail, mutation, cache invalidation, notification, report and document flows. Assert client/project, invoice/client, contract/project, asset/version/folder and comment/parent relations. Switch the dual member between organizations and repeat with warm caches, background operations and different role assignments. Verify visible rows and writes under the actual authenticated role, storage policies and worker identities. Keep service simulations local and capture evidence without personal data. These tests were not executed in this read-only audit.

**Phase 6 sequencing.** Split the DB/session cycle through the DB owner first. Give the tRPC composition root and Inngest registration explicit architectural homes. Move notifications and realtime contracts to a dependency layer with no feature imports, then remove feature-to-app imports and isolate the storage seed. Re-run the wrapped boundary baseline after each group. Split large server modules before cosmetic UI decomposition. No change to globals.css or shared UI components is needed for this plan.
