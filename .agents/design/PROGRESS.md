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
Running:
- Live demo server on `http://127.0.0.1:3170` + one-click local login switcher on `http://127.0.0.1:3172`
Deferred (owner decision):
- Landing page redesign (`src/app/(marketing)`, `src/components/landing`) — untouched per owner
- Rule 2 server/proxy items in `IDEAS.md` (`portal.projectAssets` null author, styled 503 in `src/proxy.ts`)
- Merging `design/v2.2.0` to `main` (only on explicit owner instruction)
