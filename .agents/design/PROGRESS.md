# Design progress (v2.2.0 — app-wide UI refinement, landing excluded)

Current phase: **App-Wide Refinement — Stage 1** (foundation, subtle dark shades, selective light-blue accents, shadows, motion, shared primitives, app & portal shells; landing page excluded per owner)
Done:
- Phase 0: Local PG 18 demo fixture, 810 `before` PNGs, 2 PDFs, `INVENTORY.md`, `IDEAS.md`, loopback-pinned capture scripts (`a564750`)
- v2.2.0 Foundation & Core (`cd8cdcf`, `5ef4f5a`, `4d73dca`, `53f14c4`): Neutral `#0a0a0a`/`#121212` obsidian dark & `#fff`/`#fafafa` light, `Geist` + `Geist Mono`, 31 shared primitives, grouped collapsible 240 px sidebar, `/dashboard`, `/invoices`, `/portal`, `/portal/invoices`
Running:
- Stage 1: Foundation, tokens, motion, shared primitives & workspace/portal shells (`v2-refine-foundation`, excluding `src/app/(marketing)` and `src/components/landing`)
Queued Stage 2 batches (2 workers max, zero file overlap, landing excluded):
- Batch A: Auth & Onboarding + Public Token & System pages (`/login`, `/sign-up`, `/verify`, `/forgot-password`, `/update-password`, `/onboarding*`, `/client/auth`, `/invite/accept`, `/share/[token]`, `/sign/[token]*`, `/csat/[token]`, `/domain-not-found`, `not-found`, `error`, `global-error`, `loading`)
- Batch B: Clients, Client Detail, Contacts + Dashboard refinement
- Batch C: Projects, Project Detail, Files, File Review, Project Invoices & Project Templates
- Batch D: Invoices (list, create, edit, detail, recurring) & Time Tracking
- Batch E: Contracts, Editor, Templates + Analytics, Pulse & Reports
- Batch F: Messages, Notifications, Activity & Digests
- Batch G: All Settings pages & Org Switching + Remaining Client Portal pages
Needs owner:
- (none right now; will present live preview after full app refinement passes verification)
