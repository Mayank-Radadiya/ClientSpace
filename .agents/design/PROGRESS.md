# Design progress (v2.2.0 — app-wide UI refinement, landing excluded)

Current phase: **App-Wide Refinement — Stage 2** (Batches B & C running in parallel; landing excluded)
Done:
- Phase 0: Local PG 18 demo fixture, 810 `before` PNGs, 2 PDFs, `INVENTORY.md`, `IDEAS.md`, loopback-pinned capture scripts (`a564750`)
- v2.2.0 Foundation & Core (`cd8cdcf`, `5ef4f5a`, `4d73dca`, `53f14c4`)
- **Stage 1 Refinement (`f4eba88`):** Subtle obsidian dark surface ladder, crisp hairlines & inset top rims, selective light-blue accents (`>= 6.10:1`), 140/200/280 ms reduced-motion-safe transitions across 22 primitives & workspace/portal shells; 0 marketing/landing edits; 1,492/1,492 unit, 134/134 Playwright
- **Stage 2 Batch A (Auth, Onboarding, Public Token & System pages):** Merged into `design/v2.2.0` (`ff2fe52`, 39 files, net -318 lines, 0 raw hex, 120+6 captures clean, 216 unit, 47 isolated Playwright + full `verify.sh` passed)
Running:
- Stage 2 Batch B: Clients, Client Detail & Contacts (`v2-refine-batch-b`)
- Stage 2 Batch C: Projects, Project Detail, Files, File Review, Project Invoices & Project Templates (`v2-refine-batch-c`)
Queued Stage 2 batches (2 workers max, zero overlap, landing excluded):
- Batch D: Invoices (list, create, edit, detail, recurring) & Time Tracking
- Batch E: Contracts, Editor, Templates + Analytics, Pulse & Reports
- Batch F: Messages, Notifications, Activity & Digests
- Batch G: All Settings pages & Org Switching + Remaining Client Portal pages
Needs owner:
- (none right now; live preview once full app refinement passes verification)
