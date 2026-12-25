# ClientSpace v2.0.0 Progress

Last updated: 2026-12-25
Branch: `v2.0.0` (branched from `main` at `11549ab`; dirty `main` working tree left untouched)
Orchestration run: `run_8ca585615943`
Orca item: `item:4`

## Phase Status

- **Phase 0 (Reliable base):** Done
  - `lint` script changed to `eslint src` (`package.json`)
  - Bun only: `package-lock.json` removed after `bun install`, `next build`, and `verify.sh` passed
  - `eslint.config.mjs`: added `{ from: "ui", allow: ["lib"] }` (0 UI boundary errors remain; 42 non-UI boundary errors left)
  - Deleted unauthenticated `src/app/actions.ts` (`createTestUser`)
  - Added Playwright (`@playwright/test@1.66.1`, Chromium, 1 worker) in `playwright.config.ts` and `e2e/smoke.spec.ts`
  - Excluded `e2e/**` from `vitest.config.ts`
  - Added `scripts/agent/heavy.sh` (cross-worktree lock for 8 GB Mac) and `scripts/agent/verify.sh` (tsc, lint baseline gate, vitest, build, playwright)
  - Locked `.agents/lint-baseline` at `271` errors (245 warnings)
  - `.gitignore` narrowed so `.agents/lint-baseline` and `.agents/state/` are tracked while `.agents/skills/` stays ignored
  - Verified: `tsc --noEmit` (0), `eslint src` (271 errors <= 271), `vitest` (3/3), `next build` (pass with non-routable placeholders), `playwright test` (2/2)
- **Phase 1 (Audit):** Starting (2 read-only workers)
- **Phase 2 (Security and money):** Pending
- **Phase 3 (Repair existing features):** Pending
- **Phase 4 (New features):** Pending
- **Phase 5 (Premium UI):** Pending
- **Phase 6 (Release quality):** Pending

## Done

- Phase 0 base setup committed on `v2.0.0`

## Running

- None yet (Phase 1 audit workers launching next)

## Blocked / Needs Owner Confirmation

- `.env.local` issues (listed once, values not inspected/printed):
  - Empty: `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `VERCEL_TEAM_ID`
  - Placeholder: `VERCEL_PROJECT_ID`
  - Duplicate key: `INTERNAL_API_SECRET` (empty line followed by set line)
  - Trailing space before `=`: `RESEND_WEBHOOK_SECRET `
  - Missing (present in `.env.example`): `GEMINI_API_KEY`, `NOTIFICATIONS_FROM_EMAIL`
  - Stripe keys in `.env.local` are test keys (`sk_test_...`, `pk_test_...`) and webhook secret is `whsec_...`
- Remote Supabase / DB safety: `NEXT_PUBLIC_SUPABASE_URL` points to `ljljzmoowkhyqoiunxjz.supabase.co` and `DATABASE_URL` points to `aws-1-ap-south-1.pooler.supabase.com:5432`. Confirm before running migrations, seeding, or live integration tests against it (no destructive DB changes or real emails without confirmation).
- Dirty `main` working tree left untouched (13 modified files including `Navbar.tsx` swapping `/login` and `/sign-up`, `bun.lock` adding `lenis`, and auth/onboarding `motion.create` edits).

## Early Findings (for Phase 1/2)

- `src/proxy.ts`: `CLIENTSPACE_HOSTS` uses `hostname.includes(...)` (spoofable custom-domain bypass), excludes `127.0.0.1` (causes `/domain-not-found` and `/login` redirect loop locally), creates `sanitizedHeaders` without passing it downstream, and sets `x-org-id`/`x-org-slug`/`x-custom-domain` on response headers instead of request headers.
- Top-level SDK instantiation (`new Resend(process.env.RESEND_API_KEY)` in `src/emails/send.ts:23`, `src/inngest/functions/notification-dispatch.ts:111`, and `new Stripe(...)` in `src/lib/stripe/server.ts:14`) breaks `next build` when env vars are absent; Phase 0 `verify.sh` injects non-routable build placeholders when unset, and Phase 2/3 should make SDK clients lazy-initialized.
- Missing route: `/api/webhooks/stripe` does not exist yet (only `/api/webhooks/resend` exists).

## Next

- Launch 2 read-only Phase 1 audit workers:
  1. Features, routes & README claims audit
  2. Security, DB/RLS, payments, auth & lint/architecture baseline audit
