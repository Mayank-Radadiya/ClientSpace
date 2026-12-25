# ClientSpace v2.0.0 Execution Plan

Generated from Phase 1 audits (`.agents/state/FEATURES.md` and `BASELINE.md`) at commit `b9b794c`.
Branch target: `v2.0.0` (never merge/push to `main`).
Concurrency: max 2 workers at once; 1 heavy command at a time via `scripts/agent/heavy.sh`.
Shared-path rule: never run in parallel two tasks touching `src/db/`, `drizzle/`, `package.json`, `src/app/globals.css`, or `src/components/ui/`.
Sign-in governance rule: preserve password rules, MFA, OAuth, and lockout semantics unless owner approves changes.

## Phase 2 — Security and Money (gpt-6.2-sol, high/xhigh — conserving Astra quota per owner)

### Wave 2.1 (parallel — disjoint paths)
1. **P2-DB (`fix/db-stripe-storage-signing-schema`)** — owns `src/db/`, `drizzle/`, `supabase/`
   - Add `stripe_webhook_events` table for durable webhook idempotency (B01/B05)
   - Additive columns on `contracts` (`documentSnapshot`, `signingHashVersion`, canonical `signedAt` usage) and `invoices` (`pdfStorageBucket`, `pdfStorageKey`) — no drops! (B03/B04)
   - Add RLS enablement/policies SQL for `auth_events`, `bounced_emails`, `client_notes`, `contacts`, `notification_preferences`, `project_health`, `project_notes`, and `plan_limits` (B07)
   - Document `0017_auth_events.sql` vs `0017_pale_microbe.sql` discrepancy without rewriting applied history
   - Add explicit scoped service/system helper in `src/db/` so background jobs avoid session-resolving `db` (B11/B12)
   - Break 3-file import cycle (`createDrizzleClient.ts -> session.ts -> getOrgMemberships.ts -> createDrizzleClient.ts`, B16)
   - Fix `db -> lib` lint boundary in `src/db/seed/setup-invoice-storage.ts` and default private buckets (`public: false`) for invoices/contracts/signatures
   - Unit tests verifying schema, RLS SQL manifest coverage, private bucket config, and cycle removal

2. **P2-SEC-EDGE (`fix/security-proxy-csp-webhooks-resend`)** — excludes `src/db/`, `drizzle/`, `package.json`, `globals.css`, `src/components/ui/`
   - Fix `src/proxy.ts` host classification (explicit allowlist, `127.0.0.1`/`[::1]` for local dev/e2e), forward `sanitizedHeaders`, pass `x-org-id`/`x-org-slug`/`x-custom-domain` on request headers (B09)
   - Harden `next.config.ts` CSP: remove `unsafe-eval` in production, add `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, Stripe origins (B13)
   - Fix `/api/webhooks/resend` with Svix signature verification (`svix-id`, `svix-timestamp`, `svix-signature`, fail-closed when secret missing), return 500 on DB error, deduplicate recipients, redact PII logs (B06)
   - Lazy-initialize SDK clients in `src/lib/stripe/server.ts`, `src/emails/send.ts`, and `src/inngest/functions/notification-dispatch.ts` (B14)
   - Guard `reset.ts` against non-disposable targets; clean up `/api/health` readiness/liveness response (B18)
   - Harden Slack webhook outbound call (`https` parsed host, timeout, no redirects)
   - Unit tests for proxy, CSP, Resend webhook, lazy SDK init, and Slack webhook validation

### Wave 2.2 (parallel after P2-DB merges — disjoint paths)
3. **P2-PAYMENTS (`feat/stripe-webhook-and-connect-safety`)**
   - Add `src/app/api/webhooks/stripe/route.ts` with raw-body Stripe signature verification, durable `stripe_webhook_events` idempotency, dispatching existing Inngest events (`stripe/payment.succeeded`, `stripe/payment.failed`, `stripe/account.updated`)
   - Align Stripe Connect charge model between `createPaymentIntent` and retrieval (B05)
   - Make all 3 Stripe Inngest handlers atomic/idempotent with amount/currency verification and terminal `paid` state protection
   - Unit tests with synthetic Stripe fixtures (valid/invalid sig, duplicate delivery, late failure after paid, missing invoice, amount mismatch, Connect account updated)

4. **P2-STORAGE-SIGNING (`fix/private-storage-and-signing-integrity`)**
   - Fix contract signing request email link to send raw transient token instead of stored SHA-256 hash (B02)
   - Make invoice PDFs, signed contracts, and signatures private using typed bucket/key refs + short-lived signed URLs via authorized helpers/endpoints; fix portal router mismatch (B03)
   - Make contract signature hash cover full canonical document snapshot + contract ID + signer info + single persisted `signedAt`; update `AuditTrailCard.tsx` to verify against snapshot and label legacy rows accurately (B04)
   - Unify project file uploads to canonical server-generated keys with MIME/extension/size/membership checks (B08)
   - Move `retryFailedPdfs.ts` and signing page/action to explicit service helper (B11/B12)
   - Unit tests for link round-trip, hash verification/tamper detection, signed URL auth denial, and upload path validation

### Wave 2.3 (after Wave 2.2 merges)
5. **P2-ISOLATION (`test/two-org-isolation-and-review`)**
   - Fix missing role checks found in audit (e.g., `organizations.*` email domain & branding mutations checked against owner/admin policy)
   - Add automated 2-organization isolation suite (Org A vs Org B across owner/admin/member/client/dual-member/non-participant) exercising tRPC routers, server actions, and API routes (B07)
   - Check every `withRLS` / cache key / client-relation guard; run full review

## Phase 3 — Repair Existing Features (gpt-6.2-sol, medium; one flow per task with e2e test)

1. **P3-AUTH**: Marketing CTAs (`/signup` -> `/sign-up`), dead `#` footer/legal links, `FinalCta.tsx` mock submit, unified logout (`logoutAction`), stale route guards, `UpdatePasswordForm` pending indicator, onboarding `has_org` bounce fix (preserving sign-in rules per Hard rule 5).
2. **P3-CLIENTS**: `AddClientModal` persisted fields + invite toggle + resend/revoke UI, archive/lifecycle sync, bulk delete/CSV escaping, `/invoices/new` & `/projects/new` links, real client files tab, retire/wire `ClientDetailSheet`, `ClientHealthBanner` overdue days & handlers.
3. **P3-PROJECTS-FILES**: Project filters/pagination/overdue/export, `ProjectCard` actions & progress, milestone save/delete persistence + full cache hydration + Kanban controls, quick invoice fix, unified uploads + folder picker + client upload refresh + remove unrelated milestone update in bulk approve.
4. **P3-CONTRACTS**: Flush debounced edits before send, consistent preview/sign/PDF content, real `/sign/[token]/success` status lookup, real agency recipient, error handling & e2e.
5. **P3-INVOICES**: Builder initialization/draft/defaults/invalidation, toolbar date filter/CSV/PDF export, >100 invoice pagination & currency partitioning, unified status+PDF dispatch + overdue handling, Connect `/settings/billing/connect/refresh` & `/callback` routes, portal invoice payment link.
6. **P3-PORTAL**: Active-org client resolution (no implicit email relinking without owner review), exclude draft invoices from client view, real `/portal/documents` counts from assets, real `/portal/settings` profile/password/notification saves (no fake 800ms saves).
7. **P3-NOTIFICATIONS-ACTIVITY**: Missing activity log writes on project/invoice/contract events, role-aware notification links for client vs team, portal activity whitelist, query error/retry branches.
8. **P3-ANALYTICS-REPORTS**: Remove hardcoded dashboard deltas, fix 5-project status donut, partition currencies, wire `ProjectHealthSection` AI records, honor PDF report section toggles & period label.
9. **P3-SETTINGS-DOMAIN**: Active org scoping, separate portal domain (`customDomain`) vs email domain (`organizations`), align `src/proxy.ts` rewrite with real portal slug route, fix hardcoded `clientspace.qzz.io` links, add `public/og-image.png`, remove/gate `/loader`.

## Phase 4 — New Features (frozen 11-feature roadmap from `.agents/ORCA_MASTER_PROMPT.md`)

Note: serialize any task touching `src/db/` or `drizzle/` (combine or sequence schema migrations carefully!).
1. **P4-01 Real client messaging** (DB schema + RLS + tRPC + portal Messages + agency inbox + e2e; remove unsupported attachment affordance).
2. **P4-02 Duplicate invoice** (wire across `InvoiceRow`, `InvoiceList`, mobile `InvoiceCard`; fresh draft + number, copied items/tax/currency/notes, reset PDF/payment + e2e).
3. **P4-03 Time tracking & 1-click billable invoicing** (log hours per project/milestone, budget burn-rate bar, convert unbilled hours to invoice line items + e2e).
4. **P4-04 Recurring invoices & automated payment reminders** (retainer schedules + due/overdue nudges via Inngest cron and Resend + tests/e2e).
5. **P4-05 Public share links** (activate `share_links` table with expiry, optional password, rate limit, read-only project/asset review view + tests/e2e).
6. **P4-06 Automated CSAT surveys & client pulse analytics** (activate `csat_responses` table on project completion, surfaced in Analytics + tests/e2e).
7. **P4-07 Contract templates with merge variables & reusable clause library** (`{{client.company}}`, `{{project.deadline}}`, `{{total}}` with live preview & escaping + tests/e2e).
8. **P4-08 Project templates & guided client onboarding checklist** (reusable milestone/folder blueprints + portal checklist for intake, assets, contract, deposit + tests/e2e).
9. **P4-09 Unified portal "Needs Attention" hub & client-facing milestone timeline** (combine pending approvals, unsigned contracts, unpaid invoices, unread messages + visual roadmap + e2e).
10. **P4-10 AI weekly client status digest & change-order summary** (reuse Gemini + Inngest to draft plain-English updates and summarize unresolved proofing threads + tests).
11. **P4-11 Slack alerts & signed outbound webhooks** (wire `organizations.slackWebhookUrl` + webhook subscriptions for approvals, signatures, and payments with HMAC signing, SSRF defense, retries + tests).

## Phase 5 — Premium UI (use `.agents/skills/ui-system/SKILL.md`; gpt-6.2-sol, medium)

1. **P5-TOKENS** (alone; touches `src/app/globals.css`): Geist / Geist Mono, `tabular-nums`, single `:root` and `.dark` token blocks, exact palette from `ui-system`, focus rings.
2. **P5-SHELL** (alone; touches `src/components/ui/`): replace `goey-toast` with `sonner`, shared lifecycle rail component (invoice/contract/file), skeleton/empty/error primitives, keyboard nav, unused UI cleanup verified by imports.
3. **P5-AREAS** (per area, parallel-safe): remove hardcoded hex colors in TSX (474 baseline), marketing/auth, dashboard/analytics/reports, clients/contacts, projects/files, contracts/invoices, portal/settings — responsive 360px & 1440px, light & dark, screenshots & keyboard checks, e2e green.

## Phase 6 — Release Quality (gpt-6-luna medium for cleanup/docs; gpt-6.3-astra high for final review)

1. Zero lint errors (`.agents/lint-baseline` driven `271 -> 0`), fix all 42 `boundaries/element-types` errors.
2. No `any` in changed code; split touched files over 400 lines.
3. Remove unused packages (verify build + tests after removal).
4. Keep `.env.example` accurate. Document `STRIPE_CONNECT_WEBHOOK_SECRET` for `/api/webhooks/stripe/connect` alongside the platform `STRIPE_WEBHOOK_SECRET` in `.env.example`. Update `README.md` to match verified reality (remove unsubstantiated MFA/OAuth claims).
5. Add `.github/workflows/ci.yml` (allow in `.gitignore` if ignored).
6. Check page speed (Next build sizes + Playwright load timings).
7. Final read-only review (`.agents/skills/review-change/SKILL.md`, `gpt-6.3-astra`, high) + `RELEASE.md` (no merge to `main`).
