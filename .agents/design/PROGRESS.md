# Design progress (v2.2.0 — app-wide UI refinement, landing excluded)

Current phase: **Complete — Ready for Owner Live Preview**
Done:
- Phase 0: Local PG 18 demo fixture, 810 `before` PNGs, 2 PDFs, `INVENTORY.md`, `IDEAS.md`, loopback-pinned capture scripts (`a564750`)
- v2.2.0 Foundation & Core (`cd8cdcf`, `5ef4f5a`, `4d73dca`, `53f14c4`)
- **Stage 1 Refinement (`f4eba88`):** Subtle obsidian dark ladder, hairlines & inset top rims, selective light-blue accents (`>= 6.10:1`), 140/200/280 ms reduced-motion-safe transitions across 22 primitives & workspace/portal shells
- **Batch A (`7366912`):** Auth, Onboarding, Public Token & System pages (39 files, net -318, 0 hex, 120+6 PNGs)
- **Batch B (`44ed8ef`):** Clients, Client Detail & Contacts (25 files, net -73, 0 hex, 86 PNGs, 520/520 contrast)
- **Batch C (`9138676`):** Projects, Detail, Files, Proofing & Templates (50 files, net -1,394, 0 hex, 64 PNGs)
- **Batch D (`0f754a2`):** Invoices builder/detail/recurring & Time Tracking (21 files, legacy Geist/hex cleaned, 54 PNGs)
- **Batch E (`a3eb9cb`):** Contracts, Editor, Templates + Analytics, Pulse & Reports (21 files, 0 hex, 66/66 PNGs)
- **Batch F (`8c1dab6`):** Messages, Notifications (0 hydration errors), Activity (fixed undefined `metadata.event` crash) & Digests (19 files, 0 hex)
- **Batch G (`89bdb48`):** All Settings pages, Org Switching & Remaining Client Portal pages (41 files, 114 PNGs, eliminated Phase 0 `DOMMatrix` SSR error on portal files)
- **Stage 3 Final Verification (`89bdb48`):** 0 marketing/landing edits, 0 raw hex across 251 TS/TSX files, 0 `FlowX`, 0 TS/ESLint errors (63 warnings, down from 123), 149/149 Vitest (1,494/1,494 tests), clean build, 134/134 Playwright E2E, 20/20 routes (80/80 dark+light 390+1440 checks) HTTP 200 with 0 errors and 0 overflow
- **Comprehensive UI Polish Pass (`2463a97..1bd868b`, 154 files, `+2,016 / -1,985`, net `+31` lines):**
  - Wave 1 (`3702db8`): 570-file drift audit + 40 shared foundation/UI/shell/portal chrome files, fixed double focus-ring cascade
  - Wave 2 Bucket B (`d8088ad`): Clients, Contacts, Dashboard (20 files, 0 drift, 12 DOM hex & 19 `rgba` removed, 40/40 unit, 22 smoke PNGs)
  - Wave 2 Bucket C (`10089a7`): Projects, Files, Templates, Comments (42 files, 0 drift, 317 non-token colors & 54 button focus gaps cleared, 84/84 unit, 12 smoke PNGs)
  - Wave 2 Bucket A (`34593cb`): Auth, Client-Auth, Onboarding, Signing (7 files, 0 drift, fixed `invitation.module.css` selector & `ClientAuthForm` hydration mismatch, 85/85 unit, 30 smoke PNGs)
  - Wave 2 Bucket G (`2d51193`): Proofing, `SlideToApprove`, Settings, Webhooks, Portal (11 files, 94-file scan at 0 drift, reduced-motion approval button 5.71:1, error thumb repaired to 6.29:1 light / 10.52:1 dark, 122/122 unit, 44 smoke PNGs)
  - Wave 2 Bucket D (`eaf41d5`): Invoices, Recurring, Time Tracking (15 files, 61-file scan at 0 drift excl. 24 print-only `InvoicePDF.tsx` hex, 164/164 unit, 34 smoke/dialog PNGs)
  - Wave 2 Buckets E+F (`4dcd22d`): Contracts, Templates, Analytics, Reports, CSAT, Messages, Notifications, Activity, Digests (19 files, 60-file scan at 0 drift excl. 15 print-only `ContractPDF.tsx` hex, 108/108 unit, 24+20+24 fixture checks)
  - Wave 3 Verification (`1bd868b`): Restored `PortalSidebar.tsx` mobile menu focus outline (`e2e/portal-hub.spec.ts:179`), confirmed 0 landing/marketing edits, 0 non-PDF raw DOM hex, 0 non-landing `transition-all`, 0 `FlowX`, clean `git diff --check`, 0 TS errors, 0 ESLint errors (28 warnings, down from 123), 149/149 Vitest (1,494/1,494 tests), clean Next build, and 134/134 Playwright E2E (126 `verify.sh` + 8 Phase 0 design fixture)
Running:
- Live demo server on `http://127.0.0.1:3170` + one-click local login switcher on `http://127.0.0.1:3172`
Deferred (owner decision):
- Landing page redesign (`src/app/(marketing)`, `src/components/landing`) — untouched per owner
- Rule 2 server/proxy items in `IDEAS.md` (`portal.projectAssets` null author, styled 503 in `src/proxy.ts`)
- Merging `design/v2.2.0` to `main` (only on explicit owner instruction)
