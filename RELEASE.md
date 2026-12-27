# ClientSpace v2.0.0 Release Guide

Branch: `v2.0.0` (branched from `main` at `11549ab`; `main` left untouched)
Verified code merge commit: `48cdb52`
Date: 2026-12-27

## Verified Quality Gate (`48cdb52`)

Run command: `set -o pipefail && REQUIRE_ISOLATION_DB=1 scripts/agent/heavy.sh scripts/agent/verify.sh`

| Check                                              | Result                                                                                                                            |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript (`bunx tsc --noEmit`)                   | Passed (`0` errors)                                                                                                               |
| ESLint (`eslint src`, baseline `0`)                | **`0` errors**, `123` warnings (down from **`271` errors** at Phase 0; zero suppressions added, 14 obsolete suppressions removed) |
| Vitest (`REQUIRE_ISOLATION_DB=1`, PostgreSQL 18.7) | **`1,380/1,380` passed** across **`146` files** (`373` real PostgreSQL 18 isolation tests across Phases 11–15 RLS)                |
| Production build (`next build`)                    | Passed (`22/22` static pages)                                                                                                     |
| Playwright Chromium (`24` spec files)              | **`117/117` passed** (`1.1m`; up from `2` at Phase 0)                                                                             |

Scope summary (`11549ab..48cdb52`): `303` commits, `815` files changed (`+84,990 / -40,915`), `32` mounted tRPC routers, zero `"coming soon"` stubs, zero dead `/#` links, zero mock authenticated portal/dashboard datasets.

## What Changed

### Phase 0–1 — Reliable Base & Full Audit

- Bun package/script baseline, `eslint src` with `eslint-plugin-boundaries`, Playwright Chromium, serialized `scripts/agent/heavy.sh` and `scripts/agent/verify.sh`, and `.agents/lint-baseline` tightening gate.
- Complete static audit of all 52 pages, 7 API handlers, 116+ tRPC procedures, 45 server actions, and RLS policies (`.agents/state/FEATURES.md`, `BASELINE.md`, `PLAN.md`, `IDEAS.md`).

### Phase 2 — Security, Multi-Tenancy, Storage & Payments

- Split Stripe platform (`/api/webhooks/stripe`) and Connect (`/api/webhooks/stripe/connect`) webhooks with raw-body signature verification, row-locked `stripe_webhook_events` idempotency, current-intent/amount/currency reconciliation, and delivery-time `paid` guards.
- Private document storage (`invoices-pdf`, `contracts-pdf`, `signatures`) with short-lived signed URLs, canonical server-issued uploads, strict PNG chunk validation, canonical sanitized contract snapshots, stored-XSS fixes, and `v2` snapshot+timestamp signing hashes.
- Hardened PostgreSQL RLS (`phase11`–`phase15`), immutable `org_id` triggers, explicit `withSystemRLS` isolation, removed admin password overwrite and `email_confirm: true` pre-account-takeover, verified active-org and custom-host binding, and full two-organization PostgreSQL 18 isolation suite (`103` tests in `tests/isolation/two-organizations.test.ts`).

### Phase 3 — Existing Feature Repairs (8/8)

- Auth & marketing (`/sign-up`, unified `logoutAction`, safe `?next=` return path, first-party forgot/update password, real CTAs, `public/og-image.png`, removed `/loader`).
- Analytics & dashboard (removed fake deltas, honest currency-partitioned totals, read-only health section, RFC-4180 formula-safe CSV).
- Portal (real grouped RLS document counts, honest profile/notification prefs, active-org invoice ownership, upload refresh, route guards).
- Invoices (real drafts/prefills, fractional tax/quantity rounding, date filters, fresh snapshots, PDF readiness polling, Connect callbacks).
- Clients & contacts (honest invite delivery outcomes, CSV pruning, partial bulk-delete recovery, role-gated actions).
- Projects & files (tenant-scoped pagination/filters/CSV, milestone persistence, transaction-locked deletes, unified uploads).
- Settings, custom domains, notifications, and contracts (custom vs email domain separation, cookie-free `GET`/`HEAD /switch-org/open` with CSRF `POST`, contract save-flush/abort, SHA-256 `/sign/[token]/success`, comment-before-mention dispatch).

### Phase 4 — New Features (11/11) & Database Hardening

- **P4-01 Real Client Messaging & Agency Inbox:** `/messages` and `/portal/messages`, per-user unread cursors, plain-text XSS safety, fail-closed messaging limiter.
- **P4-02 Duplicate Invoice:** owner/admin `withRLS` draft duplication, shared per-org advisory lock and durable `next_invoice_number` high-water claim.
- **P4-03 Time Tracking & 1-Click Invoicing:** client-denied time tracking, project budget burn, atomic locked draft conversion (`<=50` positive lines), draft-delete unlinking, draft exclusion from portal/PDF/payments.
- **P4-04 Recurring Invoices & Automated Reminders:** schedule CRUD, deterministic UTC month-end advancement, `FOR UPDATE` + CAS issuance, `-3/0/+7/+14` reminder logs with bounded idempotent retries for definite rejections (`400/401/403/422/429`) and unknown-outcome suppression.
- **P4-05 Public Share Links:** SHA-256 hashed CSPRNG tokens, fail-closed HMAC cookies/receipts, scrypt password gate, token+IP budgets, atomic `maxViews`, privacy headers.
- **P4-06 CSAT Surveys & Pulse Analytics:** single-use HMAC-SHA256 7-day links, immutable insert, workspace recovery on `/analytics/pulse`.
- **P4-07 Contract Templates & Clause Library:** 8-variable escaped merge engine, inline-split placeholder warning, normalized HTML cap, pending-save and matched-preview guards.
- **P4-08 Project Templates & Client Onboarding Checklist:** role-gated CRUD, canonical `/portal/` `actionUrl` validation, shared org quota lock, client-only `pending -> completed` trigger.
- **P4-09 Unified Portal Needs Attention Hub & Milestone Timeline:** client-only hub with independent per-category retry, scoped unsigned-contract reader exposing only `{ id, title, status, hasActiveSigningLink }`, currency-partitioned unpaid invoices, self-excluded unread messages.
- **P4-10 AI Weekly Client Status Digest:** lazy `src/lib/ai/gemini.ts`, server-only `withSystemRLS` redaction + NFC/domain stripping before clipping, raw-row SHA-256 `reviewHash`, commit-before-send publish, fail-closed `STATUS_DIGEST_DELIVERY_SECRET` HMAC delivery journal with monotonic sequence and overlapping-attempt uncertainty preservation.
- **P4-11 Slack Alerts & Signed Outbound Webhooks:** AES-256-GCM AAD `WEBHOOK_ENCRYPTION_KEY` encryption, once-shown secret, pinned-IP SSRF-safe HTTPS transport, HMAC-SHA256 exact-body signatures, guarded legacy Slack endpoints, org-scoped query keys, `SubscriptionDialog` split.

### Phase 5 — Premium UI & Accessibility

- Single `:root`/`.dark` `ui-system` palette blocks, Geist Sans & Mono (`src/lib/fonts.ts`), `6px`/`10px` radii, `2px` focus ring, reduced-motion handling.
- Removed `goey-toast` (single themed `sonner` mount), added `LifecycleRail` (all 13 statuses adopted on invoice, portal invoice, contract, and file detail views), `EmptyState`, `ErrorState`, `PageSkeleton`, fixed badge contrast (`>= 5.41:1`), toast contrast (`>= 6.04:1`), and rail contrast (`>= 5.98:1` light / `>= 6.72:1` dark).
- Migrated all hardcoded `text-white` compat shims (removed all 6 `globals.css` compat rules), migrated `projects` (`197 -> 0`), `dashboard` (`23 -> 0`), and `components` (`19 -> 6` WebGL-only) TSX hex colors to semantic tokens, aligned 6 distinct dashboard donut colors (`success` reserved for `completed`, `review` aligned to `warning`), and fixed the collapsed `2px` landing `Testimonials.tsx` cards (`14.36:1`/`13.12:1` quote contrast, zero overflow).
- Fixed `#418` login hydration orbs, `Hero` SSR/CSR + reduced-motion mismatch, `Comparison` 360px heading overflow, `ClientHeader`/`PortalSidebar` mobile overlap, and captured settled `360px` dark webhook dialog screenshot.

### Phase 6 — Release Quality & Final Audit Hardening

- Added `.github/workflows/ci.yml` (frozen Bun, Node 24, PostgreSQL 18 service + binaries, `REQUIRE_ISOLATION_DB=1`, Playwright Chromium, `contents: read`).
- Eliminated **all 271 ESLint errors** cleanly by moving composition roots (`src/trpc/{root,client,provider,server}`, `src/app/_components/*`, `src/inngest/notifications/server.tsx`), composing route `PageLayout` wrappers, allowing `app -> inngest` in `eslint.config.mjs`, and removing 14 obsolete suppressions.
- Removed 7 unused packages (`goey-toast`, `@formkit/auto-animate`, `@radix-ui/react-tabs`, `@tiptap/extension-text-align`, `boneyard-js`, `@types/dompurify`, `@radix-ui/react-icons`) and 24 dead UI files (`-3,146` lines).
- Hardened action error handling (sanitized generic responses for invoices, avatars, invitations, and auth), fail-closed RLS session writes, and quiet read-only expired/malformed cookie handling.
- Remediated **1 High + 4 Medium** findings from the final blind full-branch review:
  - **H1 (High):** `supabase/migrations/phase15-release-security-hardening.sql` revokes authenticated `INSERT`/`UPDATE` on provider-managed `organizations` columns and `SELECT` on `stripe_account_id`/`stripe_customer_id`; onboarding uses a narrow `withSystemRLS` insert with DB defaults; billing RPCs **and** `settings/billing/page.tsx` share `getVerifiedConnectStatus` / `verifyConnectAccount` checking Stripe `metadata.orgId === ctx.orgId`.
  - **M1 (Medium):** All 7 quota `.limit()` sites, 3 Redis-script quotas, shared exports, proxy branches, tRPC mutations, signing/upload/report routes, and both invitation acceptance actions fail closed on `{ success: true, reason: "timeout" }`, configured Redis exceptions, and missing production Redis (recoverable `AcceptInviteResult` form state on signup/signin; public GET/HEAD auth forms remain renderable).
  - **M2 (Medium):** Admin (non-owner) Stripe Connect binding runs in a locked `withSystemRLS` transaction rechecking live owner/admin membership (`FOR SHARE`), requiring `stripe_account_id IS NULL` and exactly 1 returned row.
  - **M3 (Medium):** Payment reminders distinguish definite pre-acceptance rejections (`400/401/403/422/429`, pre-send errors) from unknown outcomes, retrying with the exact `payment-reminder/${invoiceId}/${stage}` key (bounded to 3 attempts within 24 hours of first claim) while keeping unknown outcomes suppressed.
  - **M4 (Medium):** Paid invoices are immutable inside the locked mutation (`FOR UPDATE`), throwing allow-listed `InvoiceMutationConflict` for manual-paid edits and edit-vs-settlement races; `/invoices/[invoiceId]/edit` renders a read-only notice and detail link.

## Deployment Order (Critical — Follow Exactly)

See `drizzle/README.md` for full details:

1. **Supabase Auth requirement:** enable **Confirm Email = ON** so `email_confirmed_at` proves mailbox ownership during client invite acceptance.
2. **Database role requirement:** ensure the app database login can assume `service_role` for narrowly scoped `withSystemRLS` operations.
3. **Database & RLS migrations:**
   - Check `notification_preferences` for duplicate `(user_id, org_id)` rows before applying `0022_phase4_features.sql`.
   - Apply Drizzle journal entries in order through `0022_phase4_features.sql` (do not run both `0017_pale_microbe.sql` and historical `0017_auth_events.sql`).
   - Apply previously deployed base policies and supplemental migrations in original order on a fresh install.
   - Apply `supabase/migrations/phase11-v2-rls-completeness.sql`.
   - Apply `supabase/migrations/phase12-lock-project-files-uploads.sql`.
   - Apply `supabase/migrations/phase13-p4-features-rls.sql` (before Phase 4 workers start).
   - **Deploy the `v2.0.0` app build FIRST**, then apply `supabase/migrations/phase14-security-polish-rls.sql` (requires explicit org column reads/inserts).
   - Confirm the **`v2.0.0` app build** is live, then apply `supabase/migrations/phase15-release-security-hardening.sql` (serialized and safe to apply twice; revokes authenticated writes to provider-managed `organizations` columns and reads of Stripe IDs).
4. **Storage privatization cutover:** after signed-URL readers are live and any legacy public document URLs are migrated, run `bun run src/db/seed/setup-invoice-storage.ts` to mark `invoices-pdf`, `contracts-pdf`, and `signatures` private.
5. **External webhook endpoints:**
   - Stripe platform endpoint: `/api/webhooks/stripe` -> `STRIPE_WEBHOOK_SECRET`
   - Stripe Connect endpoint: `/api/webhooks/stripe/connect` -> `STRIPE_CONNECT_WEBHOOK_SECRET`
   - Resend webhook endpoint -> `RESEND_WEBHOOK_SECRET`
   - Register Inngest workers via `/api/inngest`.

## Required Environment Variables

Full template in `.env.example`:

- **Core:** `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PROJECT_ID`, `DATABASE_URL`
- **Quotas (required in production — fail closed when missing/degraded):** `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- **Proxy IP (optional outside Vercel):** `SHARE_TRUSTED_PROXY_IP_HEADER` (only when your reverse proxy overwrites this header with one client IP and direct-origin access is blocked)
- **Email (Resend):** `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `RESEND_FROM_EMAIL`, `DEFAULT_FROM_EMAIL`, `ONBOARDING_FROM_EMAIL`, `CONTRACTS_FROM_EMAIL`, `NOTIFICATIONS_FROM_EMAIL`, `INVITE_FROM_EMAIL`, `SYSTEM_NOTIFICATION_EMAIL`
- **Payments (Stripe):** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- **Background jobs (Inngest):** `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`
- **AI (Gemini):** `GEMINI_API_KEY`
- **Security secrets (server-only, stable):**
  - `INTERNAL_API_SECRET` (CSAT link signing & internal auth)
  - `STATUS_DIGEST_DELIVERY_SECRET` (dedicated stable HMAC key for digest delivery journal verification)
  - `WEBHOOK_ENCRYPTION_KEY` (base64-encoded 32 random bytes for AES-256-GCM encryption of outbound webhook signing secrets and newly saved Slack webhook URLs)
- **Custom domains (Vercel):** `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`

## How to Verify Locally

```bash
bun install --frozen-lockfile
set -o pipefail && REQUIRE_ISOLATION_DB=1 scripts/agent/heavy.sh scripts/agent/verify.sh
```

Requires Bun `>= 1.0`, Node `24` (Vitest/Vite 8 requires `^20.19.0 || >=22.12.0`), local PostgreSQL 18 binaries for disposable isolation databases, and Playwright Chromium (`bunx playwright install chromium`).

## Pending Owner / Live-Environment Verification

Automated checks ran strictly against local PostgreSQL 18.7, test doubles, and headless Chromium. Before opening production traffic, the owner should verify against live/staging environments:

- Remote Supabase database backup, **Confirm Email = ON**, `service_role` assumption, Phases 11–15 SQL rollout (app-first for Phases 14 and 15), live grants/RLS checks for both tenant roles, and private bucket cutover.
- Local `.env.local` gaps previously observed (values never printed): empty `INNGEST_EVENT_KEY`/`INNGEST_SIGNING_KEY`/`VERCEL_TEAM_ID`, placeholder `VERCEL_PROJECT_ID`, duplicate `INTERNAL_API_SECRET`, trailing space on `RESEND_WEBHOOK_SECRET `, and missing `GEMINI_API_KEY`/`NOTIFICATIONS_FROM_EMAIL`.
- Real **Stripe test-mode** end-to-end payment + Connect onboarding + webhook delivery (both platform and Connect endpoints), verifying invoice marks `paid` and Connect `metadata.orgId` matches.
- Real **Resend** sender verification, contract signing email, digest publish email, reminder email, and CSAT email delivery.
- Real **Upstash Redis**, **Inngest** cron/worker registration, **Gemini** digest/health generation, and **Vercel** custom-domain DNS verification.
- Pre-existing dirty `main` working tree (13 uncommitted files) was left untouched; merging `v2.0.0` to `main` is reserved for the owner.
- Non-blocking deferred notes: Graphify report/executable was absent in worker sandboxes; `123` non-error ESLint warnings remain tracked for optional future cleanup.
