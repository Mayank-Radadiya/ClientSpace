# Design progress (v2.2.0 — pure neutral + Geist + crisp blue)

Current phase: **Live Owner Preview** (all core surfaces merged on `design/v2.2.0`; waiting for owner sign-off before remaining route rollout)
Done:
- Phase 0: Local PG 18 demo fixture, 810 `before` PNGs, 2 PDFs, `INVENTORY.md`, `IDEAS.md`, loopback-pinned capture scripts (`a564750`)
- Phase 1–2: `BRIEF.md`, `REFERENCES.md`, **`REFERENCES_V2.md`** (all 4 owner references visited & screenshotted: Emporium, AdminCN, Chronicle MIT, `dashboard12`)
- **v2.2.0 Step 1 (Foundation & Shells):** Pure neutral `#0a0a0a`/`#121212` obsidian dark & `#fff`/`#fafafa` light, `Geist` + `Geist Mono`, crisp `#2563eb` accent, 31 shared primitives (dot badges, fixed `LifecycleRail`, 44 px coarse targets), expanded collapsible 240 px grouped sidebar, neutral portal w/ single SSR favicon, minimal marketing shell (`cd8cdcf`, merged; 1,472/1,472 unit incl. 82 contrast checks, 122/122 Playwright E2E)
- **v2.2.0 Step 2B (`/`, `/portal`, `/portal/invoices`):** Chronicle-neutral framed dashboard hero preview, alternating showcases, crisp portal `Needs attention` + dot pills, zero-overflow 390 px `/portal/invoices` (`c45595a`, merged at `5ef4f5a`, round-2 `MERGE` — scores 5/5/5/4/5/4/5/4)
- **v2.2.0 Step 2A (`/dashboard`, `/invoices`):** Emporium/`dashboard12` KPI cards, monochrome capsule `BarChart` across all months, horizontal project status breakdown, persistent `Warnings dismissed`, filter-pill `/invoices` table + USD summary, 44 px touch targets across all links/buttons/inputs (`83f4437`, merged at `4d73dca`, round-3 `MERGE` — accessibility 5/5, every score >= 4/5)
Running:
- Live demo server on `http://127.0.0.1:3170` + one-click local demo login on `http://127.0.0.1:3172`
Needs owner:
- Live preview approval in Brave (`/` landing, `/dashboard`, `/invoices`, `/portal`, `/portal/invoices`) before rolling the neutral system out to the remaining routes
Next:
- Remaining routes: auth/onboarding, clients/contacts, projects/files/templates, invoice builder/detail/recurring/time, contracts, messages (AdminCN 3-pane), notifications/activity/digests, analytics/pulse/reports, settings, remaining portal pages, public links, errors/loading, emails/PDFs
- Whole-product Lighthouse, cleanup, `DESIGN_REPORT.md`
