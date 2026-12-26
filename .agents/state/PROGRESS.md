# ClientSpace v2.0.0 Progress

Last updated: 2026-12-26
Branch: `v2.0.0` (branched from `main` at `11549ab`; dirty `main` working tree left untouched)
Orchestration run: `run_8ca585615943`
Orca item: `item:4`

## Phase Status

- **Phase 0 (Reliable base):** Done (`b9b794c`)
- **Phase 1 (Audit):** Done
  - `.agents/state/FEATURES.md` — 52 pages, 7 API handlers, 39 README feature bullets (`39 works, 33 broken, 7 mock, 3 missing, 16 needs-runtime-check`), 60 findings in Table 3, 94 stale-file candidates, env drift (25 keys in `src/`, `.env.example` gitignored by `.env*`)
  - `BASELINE.md` — 18 findings (`0 Critical, 4 High, 9 Medium, 3 Low, 2 Info`), 116 tRPC procedures, 45 server actions, 10 HTTP bindings, RLS policy matrix, all 42 ESLint boundary errors, 27 files >400 lines
  - `PLAN.md` — ordered Phases 2–6 respecting shared-path serialization
  - `IDEAS.md` — frozen out-of-scope items
- **Phase 2 (Security and money):** **COMPLETE** (`P2-SEC-EDGE`, `P2-DB`, `P2-PAYMENTS`, `P2-STORAGE-SIGNING`, `P2-ISOLATION` all merged & verified!)
- **Phase 3 (Repair existing features):** **COMPLETE (8 of 8 merged & verified!)** (`P3-AUTH-UI`, `P3-ANALYTICS-UI`, `P3-PORTAL-UI`, `P3-INVOICES-UI`, `P3-CLIENTS-UI`, `P3-MOPUP`, `P3-PROJECTS-FILES`, `P3-SETTINGS-DOMAIN` all merged)
- **Phase 4 (New features):** **In progress** — `P4-DB-BATCH` (`20900a8`), **Wave 4.1 COMPLETE** (`P4-01`, `P4-02`, `P4-03`), **`P4-04` recurring invoices & reminders (`0baaf07`)**, and **`P4-05` public share links (`10bdae5`)** merged (**5 of 11 done**); `P4-06` final fix active on separate Team workspace; `P4-07` WIP saved (`a310b97`) awaiting quota reset (`2026-12-26T09:05:15Z` / `14:35 IST`)
- **Phase 5 (Premium UI):** Pending
- **Phase 6 (Release quality):** Pending

## Done

- Phase 0 base setup (`b9b794c`)
- Phase 1 audit A (`audit-features`, `ctx_b9d9664f1660`, succeeded)
- Phase 1 audit B (`audit-security`, `ctx_96f4090a55f2`, succeeded)
- Phase 2 **P2-SEC-EDGE** merged into `v2.0.0` (`55daa56`; `verify.sh PASSED`, 67 Vitest, 271 lint, build, 2 Playwright; low follow-up: recheck Resend webhook `svix-timestamp` freshness after streaming body read)
- Phase 2 **P2-DB** merged into `v2.0.0` (`12cfd9f`/`96d1654`; Stripe receipt ledger, additive signing/PDF fields, 9-table RLS + `org_memberships`/`invitations` fixes, removed admin password overwrite & `email_confirm: true` pre-account-takeover, broke import cycle, private bucket setup; lint baseline lowered `271 -> 260`)
- Phase 2 **P2-PAYMENTS** merged into `v2.0.0` (`a125b9d`; split `/api/webhooks/stripe` & `/api/webhooks/stripe/connect`, row-locked `stripe_webhook_events` idempotency, aligned Connect charge model & intent retirement on edits/deletes, atomic Stripe Inngest handlers, delivery-time `paid` guard on failure email, deterministic Playwright webhook test)
- Phase 2 **P2-STORAGE-SIGNING** merged into `v2.0.0` (`9bcaf37`/`62c5685`; raw transient signing link, private storage + short-lived signed URLs + host-org PDF routing, `v2` snapshot+timestamp hash & honest UI, strict PNG chunk validation, canonical sanitized snapshot & struck-fee PDF, stored XSS fix, canonical uploads, hourly PDF recovery cron, explicit `withSystemRLS`; lint baseline lowered `260 -> 237`)
- Phase 3 **P3-AUTH-UI** merged into `v2.0.0` (`62cb72c`; `/signup` -> `/sign-up`, dead `#` links removed, `FinalCta` real CTA, `UpdatePasswordForm` pending state, unified `logoutAction` form boundary checking `signOut` error before clearing cookies, 360/1440px Playwright tests — `12/12` passing)
- Phase 3 **P3-ANALYTICS-UI** merged into `v2.0.0` (`41e1178`; fake dashboard deltas removed, honest unconverted amounts & `"Draft and sent invoice amount"` label, recent-project donut & 360px scroll, read-only `ProjectHealthSection`, report currency partitioning + selector + RFC-4180 CRLF formula-safe CSV preserving negative numbers, Sonner toast; lint baseline lowered `237 -> 232`)
- Phase 3 **P3-PORTAL-UI** merged into `v2.0.0` (`0f2e721`/`7679d16`; real grouped RLS document counts replacing mock categories, honest profile & comment-only email prefs, `/update-password` link, active-org `/portal/invoices/[id]` ownership, currency-partitioned dashboard totals, milestone empty copy, upload refresh, 5 Playwright portal guards; `20/20` Playwright tests, lint baseline lowered `232 -> 231`)
- Phase 2 **P2-ISOLATION** merged into `v2.0.0` (`9ef254f`; `phase12` direct `project-files` INSERT dropped, immutable `org_id` triggers on `projects`/`invoices`/`assets`/`clients`, owner/admin RLS for org settings/branding/`invoices`/`invoice_line_items`/project statuses, warm-cache revocation & reassignment invalidation, Resend post-stream freshness, failure-email/in-app/Slack `paid` guard, AI health org scoping, 2-org isolation suite verified on disposable PostgreSQL 18.7 with `REQUIRE_ISOLATION_DB=1`)
- Phase 3 **P3-INVOICES-UI** merged into `v2.0.0` (`8949e05` + `094243a` + `3ed50cc`; builder real drafts/prefills, fractional tax/quantity rounding, date filters & RFC-4180 CSV, 100-row cap labels, currency totals, authoritative fresh snapshots & PDF readiness polling, Connect return/callback routes; `REQUIRE_ISOLATION_DB=1` pass, 417 Vitest, 25/25 Playwright, lint baseline lowered `225 -> 213`)
- Phase 3 **P3-CLIENTS-UI** merged into `v2.0.0` (`8ceda3c`; honest invite delivery outcomes separating sent/suppressed/unsent, separate-client-record guidance, RFC-4180 CSV selection pruning, bulk-delete partial-completion + always refetch, role-gated Create Invoice, 360px/1440px single-line balances, real project assets tab & overdue days; `REQUIRE_ISOLATION_DB=1` pass, 429 Vitest across 48 files, 27/27 Playwright, lint baseline lowered `213 -> 210`)
- Phase 3 **P3-MOPUP** merged into `v2.0.0` (`3f472cc`; safe serialized login `?next=` return path, onboarding active-membership check + honest invite delivery warning, colleague client notes left join, draft invoice `Preparing PDF` badge gated on lifecycle, live RLS client financial & owner/admin project count aggregates, stale Phase 12 trigger function upgrade fixture; `REQUIRE_ISOLATION_DB=1` pass, 465 Vitest across 53 files, 29/29 Playwright, 210 lint errors at baseline)
- Phase 3 **P3-PROJECTS-FILES** merged into `v2.0.0` (`370067b`; tenant-scoped project filters/pagination/CSV, milestone persistence & org-scoped progress, unified uploads & immediate committed Files approval refresh, report fresh tenant-scoped recipient join & recipient-only invoices, default-free patch schema & repeated-Edit guard, transaction-locked delete guarding cross-org legacy children & linked invoices/contracts, remount list refresh, confirmed `/invoices/create?projectId=` wiring; `REQUIRE_ISOLATION_DB=1` pass, 497 Vitest across 60 files, 30/30 Playwright, lint baseline lowered `210 -> 205`)
- Phase 4 **P4-DB-BATCH** merged into `v2.0.0` (`20900a8`; Drizzle `0022_phase4_features.sql`, Phase 13 RLS for 13 new tables + `share_links`/`csat_responses`, team-only `activity_logs` SELECT, `invitations.reserved_at`, `notification_preferences` `(user_id, org_id)` uniqueness, `contracts` per-recipient email timestamps, column-excluded secrets on `share_links` and `webhook_subscriptions`, composite same-org FKs, narrow `service_role` CSAT `UPDATE (id)` row-lock with unconditional immutability trigger; `REQUIRE_ISOLATION_DB=1` pass, 560 Vitest across 61 files incl. 50 Phase 4 checks, 30/30 Playwright, 205 ESLint errors)
- Phase 3 **P3-SETTINGS-DOMAIN** merged into `v2.0.0` (`f02513c`; active-org custom vs email domain separation, fail-closed Upstash quota + verified Vercel `409`, cookie-free `GET`/`HEAD /switch-org/open` with same-origin CSRF `POST` & `getActiveOrgRole` check, local-only `signOut` on rejected custom-host login, first-party Forgot password & fragment/semicolon-safe continuation, contract save-flush/abort, SHA-256 `/sign/[token]/success`, real org owner agency email, `public/og-image.png`, `/loader` removed, invoice/signing activity logs with team-only read boundary & dashboard RSC guard, comment commit before mention dispatch, role-aware `/switch-org/open` notification links, error+retry states; `REQUIRE_ISOLATION_DB=1` pass, **648 Vitest across 74 files**, **45/45 Playwright**, lint baseline lowered **`205 -> 200`**)
- Phase 4 **P4-02 Duplicate Invoice** merged into `v2.0.0` (`651bc54`; replaced `"coming soon"` across desktop/tablet/mobile/detail with owner/admin-only `withRLS` draft duplication, shared per-org advisory lock + durable `next_invoice_number` high-water claim restoring `authenticated` for both duplicate & ordinary `createInvoice`, preserved historical cent rounding matching Stripe `amountCents`, full payment/PDF reset, navigation-locked pending guard; `REQUIRE_ISOLATION_DB=1` pass, **676 Vitest across 75 files**, **47/47 Playwright**, `200` ESLint errors)
- Phase 4 **P4-03 Time Tracking & 1-Click Billable Invoicing** merged into `v2.0.0` (`29669ae`; client-denied time tracking & project budget burn, honest member `"Your unbilled time"` view, atomic locked draft conversion with shared advisory lock & `<=50` positive lines, client-facing summaries, draft-invoice exclusion across portal list/detail/PDF/payments, atomic draft-delete `time_entries` unlinking, stale-selection conflict reconciliation; `REQUIRE_ISOLATION_DB=1` pass, **718 Vitest across 78 files**, **48/48 Playwright**, lint baseline lowered **`200 -> 199`**)
- Phase 4 **P4-01 Real Client Messaging & Agency Inbox** merged into `v2.0.0` (`f952085`; replaced mock `/portal/messages` + added `/messages` agency inbox, Phase 4 RLS, per-user unread cursors, plain-text XSS safety, fail-closed messaging rate limiter, Enter-key search guard, agency & archived-lifecycle client checks on `/switch-org/open`; `REQUIRE_ISOLATION_DB=1` pass, **754 Vitest across 81 files**, **52/52 Playwright**, `199` ESLint errors)
- Phase 4 **P4-05 Public Share Links** merged into `v2.0.0` (`10bdae5`; SHA-256 hashed CSPRNG tokens with unique `hashed:<UUID>` placeholder, zero authenticated secret projections, fail-closed HMAC cookies & download receipts, scrypt password gate, token-hash + IP budgets + opt-in `SHARE_TRUSTED_PROXY_IP_HEADER`, atomic `maxViews` + `FOR SHARE` joined download auth, `attachment`/`nosniff`/`no-store`/`no-referrer`/`noindex`; `REQUIRE_ISOLATION_DB=1` pass, **778 Vitest across 84 files**, **57/57 Playwright**, `199` ESLint errors)
- Phase 4 **P4-04 Recurring Invoices & Automated Payment Reminders** merged into `v2.0.0` (`0baaf07`; owner/admin schedule CRUD & pause/resume, anchored deterministic UTC month-end advancement across sequential & coalesced runs, `FOR UPDATE` + CAS atomic draft issuance reusing shared `invoiceNumber.ts`, active non-archived non-bounced auto-send, Resend-preflighted unique `invoice_reminder_logs` stages `-3/0/+7/+14`, fail-closed limiter; `REQUIRE_ISOLATION_DB=1` pass, **824 Vitest across 88 files**, **58/58 Playwright**, `199` ESLint errors)

## Running / Paused on Quota

- `p4-06-csat-surveys` (`feat/p4-csat-surveys` `fb1b154`, `ctx_c7381e848dec`): running on separate Team workspace (`radadiyamayank671@gmail.com`) for final 1-file workspace recovery button on `/analytics/pulse`.
- `p4-07-contract-templates` (`feat/p4-contract-templates-and-clauses`, WIP saved at `a310b97` — 19 files, 2,534 lines): paused cleanly after main Team/Plus workspace hit limit (`resetsAt: 2026-12-26T09:05:15Z` / `14:35 IST`).

## Follow-ups Tracked from Reviews (Phase 2/3)

- **Deployment invariant (required in Supabase Auth):** enable **Confirm Email = ON** so `email_confirmed_at` proves mailbox ownership during client invite acceptance; ensure app DB login can assume `service_role` for `acceptReservedClientInvitation`; deploy `phase11-v2-rls-completeness.sql` alongside updated invite code and switch storage buckets to private only after Wave 2.2 signed-URL cutover.
- `invitations`: add nullable `reserved_at` timestamp column in the serialized Phase 4 DB batch (`spec-p4-db-batch.md`) for atomic PostgreSQL stale `in_use` invite reservation reclaim (declined fragile Redis `SET NX` workaround). Note: client invitations continue through email confirmation because only general signup reaches `/verify` OTP route.
- Pre-existing React `#418` login hydration error reproduced on `v2.0.0` baseline and branch during `p3-mopup` screenshot check (`/tmp/clientspace-p3-mopup-report.md`); fix before release.
- `src/app/api/webhooks/resend/route.ts:118`: recheck `svix-timestamp` freshness after streaming read (Low).
- `src/inngest/functions/notification-dispatch.ts:171,276`: reuse scoped current-invoice `paid` guard on in-app and Slack payment-failure channels (Low).
- `.env.example` & deployment: add `STRIPE_CONNECT_WEBHOOK_SECRET` and configure separate Stripe Connect webhook endpoint (`/api/webhooks/stripe/connect`) alongside platform endpoint (`/api/webhooks/stripe`).
- `src/inngest/functions/contracts/retryIncompleteSignedContracts.ts` & `processSignedContract.ts`: add per-recipient completion columns (`signed_client_email_sent_at`, `signed_agency_email_sent_at`) via serialized DB migration + cursor/backoff past oldest 200 rows (deferred from `P2-STORAGE-SIGNING` so DB schema stays single-owner; fold into Phase 3 Contracts / Phase 4 schema batch).
- `supabase/rls-policies.sql:575,599`: remove direct authenticated `project-files` INSERT policies so all uploads go through canonical server issuance (queued for `P2-ISOLATION`).
- `src/app/(client)/portal/invoices/[id]/invoice-data.ts`: move helper and test under `src/features/portal/` in Phase 6 cleanup (Low).
- `src/features/invoices/components/InvoiceRow.tsx:429`: hide `Preparing PDF` badge on draft invoices (Low).
- `src/features/analytics/server/queries.ts:22`: 60s dashboard aggregate TTL across project-visibility-only changes (Low).
- `src/db/schema.ts:699`: change `notification_preferences` user-only uniqueness to `(user_id, org_id)` in serialized Phase 4 DB migration batch (Medium).
- `README.md:186,258`: document base + Phase 11/12 RLS setup and guarded reset invocation in Phase 6.

## Blocked / Needs Owner Confirmation

- Remote Supabase / DB safety: `NEXT_PUBLIC_SUPABASE_URL` (`ljljzmoowkhyqoiunxjz.supabase.co`) and `DATABASE_URL` (`aws-1-ap-south-1.pooler.supabase.com:5432`) are remote — no live migrations, seeds, resets, or integration writes will be run without confirmation that they are disposable/dev.
- `.env.local` issues (listed once, values never printed): empty (`INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `VERCEL_TEAM_ID`), placeholder (`VERCEL_PROJECT_ID`), duplicate (`INTERNAL_API_SECRET`), trailing space (`RESEND_WEBHOOK_SECRET `), missing vs `.env.example` (`GEMINI_API_KEY`, `NOTIFICATIONS_FROM_EMAIL`).
- Sign-in governance (Hard rule 5): password rules, MFA, OAuth, and lockout semantics preserved until owner approves changes (see B10).
- Dirty `main` working tree left untouched (13 modified files).

## Next

- `supabase/migrations/phase12-lock-project-files-uploads.sql`: tighten direct-table `invoices` client SELECT RLS to add `AND status <> 'draft'` (queued for a tiny serialized SQL follow-up migration before Phase 6 release, matching `P4-03`'s portal app-layer draft exclusion).
- `src/features/recurring-invoices/server/access.ts:14-15`: inspect raw `Cookie` header when Next `RequestCookies` drops malformed percent-encoded `active_org_id` so undecodable cookies reject cleanly instead of defaulting (Low, Phase 6).
- `tests/isolation/share-links.test.ts:350-361`: `pg_stat_activity` snapshot poll inside writer transaction can miss cold-pool connection; tighten in Phase 6 if flaky (Low).
- `src/lib/supabase/server.ts:16`: read-only expired-session auth check triggers Supabase SDK refresh log noise (2 expected `AuthApiError` traces per expired `GET`/`HEAD /switch-org/open`); clean up in Phase 6 so expired reads exit early before starting refresh.
- **Deployment requirement (P4-11):** set server-only `WEBHOOK_ENCRYPTION_KEY` (base64-encoded 32 random bytes for AES-256-GCM encryption of `webhook_subscriptions.signing_secret_ciphertext`); document in `.env.example` & `RELEASE.md` in Phase 6.
- **Next:**
  1. Approve plans, review, verify & merge Wave 4.1 (`P4-01`, `P4-02`, `P4-03`).
  2. Wave 4.2–4.4 (remaining 8 Phase 4 features: `P4-04` recurring invoices/reminders, `P4-05` public share links, `P4-06` CSAT surveys, `P4-07` contract templates/clauses, `P4-08` project templates/onboarding checklist, `P4-09` Needs Attention hub/timeline, `P4-10` AI weekly digest, `P4-11` Slack/signed webhooks).
  3. Phase 5 UI polish (`globals.css` -> `src/components/ui/` -> areas) -> Phase 6 lint `200 -> 0`, docs, CI, final review, `RELEASE.md` (never merge to `main`).
