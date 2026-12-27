# Design progress (v2.2.0 — app-wide UI refinement, landing excluded)

Current phase: **App-Wide Refinement — Stage 2** (Final Batch G running; Batches A–F all merged; landing excluded)
Done:
- Phase 0: Local PG 18 demo fixture, 810 `before` PNGs, 2 PDFs, `INVENTORY.md`, `IDEAS.md`, loopback-pinned capture scripts (`a564750`)
- v2.2.0 Foundation & Core (`cd8cdcf`, `5ef4f5a`, `4d73dca`, `53f14c4`)
- **Stage 1 Refinement (`f4eba88`):** Subtle obsidian dark ladder, hairlines & inset top rims, selective light-blue accents (`>= 6.10:1`), 140/200/280 ms reduced-motion-safe transitions; 0 marketing/landing edits; 1,492/1,492 unit, 134/134 Playwright
- **Batch A (`7366912`):** Auth, Onboarding, Public Token & System pages (39 files, net -318, 0 hex, 120+6 PNGs)
- **Batch B (`44ed8ef`):** Clients, Client Detail & Contacts (25 files, net -73, 0 hex, 86 PNGs, 520/520 contrast)
- **Batch C (`9138676`):** Projects, Detail, Files, Proofing & Templates (50 files, net -1,394, 0 hex, 64 PNGs, 84/84 unit)
- **Batch D (`0f754a2`):** Invoices builder/detail/recurring & Time Tracking (21 files, legacy Geist/hex cleaned, 54 PNGs, 1,493/1,493 unit, 134 distinct Playwright)
- **Batch E (`a3eb9cb`):** Contracts, Editor, Templates + Analytics, Pulse & Reports (21 files, 0 hex, 120/120 unit, 66/66 PNGs clean, 8/8 smoke/contrast)
- **Batch F (`8c1dab6`):** Messages, Notifications (0 hydration errors!), Activity (fixed undefined `metadata.event` crash!) & Digests (19 files, 0 hex, 46/46 unit, portal compatible)
Running:
- Stage 2 Batch G: All Settings pages, Org Switching & Remaining Client Portal pages (`v2-refine-batch-g`, Antigravity)
Queued:
- Stage 3: Final whole-app verification (`verify.sh` + zero-hex + zero-marketing-diff audit), live preview (`:3170` + `:3172`), summary report
Needs owner:
- (none right now; live preview once full app refinement passes verification)
