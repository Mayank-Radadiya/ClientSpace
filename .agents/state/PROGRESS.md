# ClientSpace v2.0.0 Progress

Last updated: 2026-12-25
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
- **Phase 3 (Repair existing features):** In progress (`P3-AUTH-UI`, `P3-ANALYTICS-UI`, `P3-PORTAL-UI`, `P3-INVOICES-UI`, `P3-CLIENTS-UI` merged; `P3-PROJECTS-FILES`, `P3-SETTINGS-DOMAIN`, and `P3-MOPUP` active)
- **Phase 4 (New features):** Pending (frozen 11-feature roadmap from `.agents/ORCA_MASTER_PROMPT.md` commit `34261fb`)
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

## Running (3 of 3 worker slots, `gpt-6.2-sol` high)

- `p3-projects-files` (`fix/projects-milestones-and-files`, `ctx_7c58e477aad1`): fixing review findings (1 Blocker cached client-join report email leak, 1 High invoice-client scoping, 7 Medium, 1 Low).
- `p3-settings-domain` (`fix/settings-domain-activity-and-contracts`, `ctx_6c0fcc434975`): plan approved with guardrails; implementing custom/email domain separation, contract flush/success/owner email, activity logs, role-aware notification links, and retry states.
- `p3-mopup` (`fix/phase3-mopup`): starting next from `v2.0.0` (safe login `?next=`, onboarding `has_org` bounce & invite warning, stale `in_use` invite TTL reclaim, colleague client notes left join, draft invoice `Preparing PDF` badge, analytics reassignment invalidation helper, `phase12` upgrade fixture).

## Follow-ups Tracked from Reviews (Phase 2/3)

- **Deployment invariant (required in Supabase Auth):** enable **Confirm Email = ON** so `email_confirmed_at` proves mailbox ownership during client invite acceptance; ensure app DB login can assume `service_role` for `acceptReservedClientInvitation`; deploy `phase11-v2-rls-completeness.sql` alongside updated invite code and switch storage buckets to private only after Wave 2.2 signed-URL cutover.
- `src/features/clients/server/actions.ts` / `queries.ts`: add stale `in_use` reservation expiry/reclaim (Medium) and invite-aware OTP verification continuation link (Low) in Phase 3 Clients/Auth.
- `src/features/clients/server/clientNotesRouter.ts:48`: left join author profiles with fallback so notes from colleagues remain visible under self-only `users` RLS (Medium, Phase 3 Clients).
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

- Merge & re-review `p3-projects-files`, `p3-settings-domain`, and `p3-mopup` one by one with `REQUIRE_ISOLATION_DB=1 scripts/agent/heavy.sh scripts/agent/verify.sh`.
- Launch Phase 4 serialized DB batch (`spec-p4-db-batch.md`) once Phase 3 completes.
