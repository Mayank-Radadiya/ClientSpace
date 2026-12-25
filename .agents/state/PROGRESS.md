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
- **Phase 2 (Security and money):** In progress — Wave 2.1 launching (`p2-db`, `p2-sec-edge`)
- **Phase 3 (Repair existing features):** Pending
- **Phase 4 (New features):** Pending (frozen 11-feature roadmap from `.agents/ORCA_MASTER_PROMPT.md` commit `34261fb`)
- **Phase 5 (Premium UI):** Pending
- **Phase 6 (Release quality):** Pending

## Done

- Phase 0 base setup (`b9b794c`)
- Phase 1 audit A (`audit-features`, `ctx_b9d9664f1660`, succeeded)
- Phase 1 audit B (`audit-security`, `ctx_96f4090a55f2`, succeeded)
- Phase 2 **P2-SEC-EDGE** merged into `v2.0.0` (`verify.sh PASSED`, 67 Vitest, 271 lint, build, 2 Playwright; 1 non-blocking low note: recheck Resend webhook `svix-timestamp` freshness after streaming body read)

## Running

- `p2-db` (`fix/db-stripe-storage-signing-schema`, `ctx_173637f622cb`): fixing Blocker (`src/features/clients/server/actions.ts` admin password overwrite fallback), High (`invitations` INSERT policy + client email binding), and invite acceptance tests

## Blocked / Needs Owner Confirmation

- Remote Supabase / DB safety: `NEXT_PUBLIC_SUPABASE_URL` (`ljljzmoowkhyqoiunxjz.supabase.co`) and `DATABASE_URL` (`aws-1-ap-south-1.pooler.supabase.com:5432`) are remote — no live migrations, seeds, resets, or integration writes will be run without confirmation that they are disposable/dev.
- `.env.local` issues (listed once, values never printed): empty (`INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `VERCEL_TEAM_ID`), placeholder (`VERCEL_PROJECT_ID`), duplicate (`INTERNAL_API_SECRET`), trailing space (`RESEND_WEBHOOK_SECRET `), missing vs `.env.example` (`GEMINI_API_KEY`, `NOTIFICATIONS_FROM_EMAIL`).
- Sign-in governance (Hard rule 5): password rules, MFA, OAuth, and lockout semantics preserved until owner approves changes (see B10).
- Dirty `main` working tree left untouched (13 modified files).

## Next

- Approve Wave 2.1 worker plans, review both diffs via blind read-only reviewers, merge one at a time with `git merge --no-ff` + `verify.sh`, push `v2.0.0`.
- Start Wave 2.2 (`p2-payments` + `p2-storage-signing`).
