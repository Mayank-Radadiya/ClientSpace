# Roadmap: ClientSpace

## Overview

### 🚧 v1.0 — Authentication Verification & Access Reconciliation

**Milestone goal:** Establish evidence for the current authentication experience and related authorization boundaries, reconcile all 35 imported constraints, and make an explicit priority/scope decision for every confirmed gap before any remediation plan exists.

The historical implementation plans inform the checklists. The four phases cover core auth journeys, shared UI and onboarding, security controls, and cross-product access boundaries. The final phase consolidates the findings and scope decisions.

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3, 4): planned milestone work.
- Decimal phases: reserved for approved urgent insertions.
- Sequential IDs and standard granularity are used because `.planning/config.json` is absent.

- [x] **Phase 1: Current Authentication Journeys** - Produce evidence-backed results for login, sign-up, verification, password recovery, password update, and onboarding. (completed 2026-12-25)
- [ ] **Phase 2: Shared Auth Experience & Onboarding** - Reconcile the imported auth UI/component targets with the actual shared experience.
- [ ] **Phase 3: Authentication Safeguards** - Verify core auth protections and make bounded decisions about MFA, OAuth, and session management.
- [ ] **Phase 4: Access-Boundary Reconciliation** - Verify cross-product authorization checks and close the 35-constraint disposition register.

## Phase Details

### Phase 1: Current Authentication Journeys
**Goal**: Reviewers can rely on a documented, evidence-backed current-state record for each primary authentication journey before any change is proposed.
**Depends on**: Nothing
**Requirements**: FLOW-01
**Success Criteria** (what must be TRUE):
  1. A reviewer can find a recorded check result for login, sign-up, verification/OTP, forgot-password, update-password, and onboarding, including the environment and method used.
  2. Each journey records its user-visible entry, success, error, and transition states, or explicitly records why a state could not be checked.
  3. Each journey has an evidence-linked form, action, and hook/onboarding handoff map so an observed discrepancy can be located without guesswork.
  4. The record distinguishes static inspection from manual or automated execution; no unrun test is reported as passing.
**Plans**: 1/1 plans complete
- [x] 01-01-PLAN.md
**UI hint**: yes

### Phase 2: Shared Auth Experience & Onboarding
**Goal**: Reviewers can determine whether the shared auth interface and onboarding targets from the imported redesign plan exist, are used, are superseded, or need a scope decision.
**Depends on**: Phase 1
**Requirements**: UX-01
**Success Criteria** (what must be TRUE):
  1. A reviewer can inspect one inventory covering auth tokens, theme behavior, shell/form structure, input/password controls, buttons, OTP/resend controls, and their current evidence.
  2. The recorded auth pages expose their actual shared layout and component behavior, with each mismatch to a staged UI constraint labeled verified, partial, absent, superseded, or decision-needed.
  3. Onboarding component and controller expectations are reconciled with the journey results rather than assumed from the historical redesign plan.
  4. `AuthCard` and auth-layout disposition are recorded with current-use evidence; neither is removed merely because an older plan proposed it.
**Plans**: TBD
**UI hint**: yes

### Phase 3: Authentication Safeguards
**Goal**: Reviewers can assess the current evidence for core authentication safeguards and keep historically optional security work behind explicit decision gates.
**Depends on**: Phase 1
**Requirements**: AUTH-SEC-01, AUTH-SEC-02
**Success Criteria** (what must be TRUE):
  1. A reviewer can trace recorded evidence for rate limiting, token blocklist groundwork, account lockout, password validation, auth audit events, security headers, internal-secret comparison, and legacy limiter retirement.
  2. Every control is labeled verified, partial, absent, not applicable, or unverified-with-next-check; the label identifies whether its evidence is static, automated, or manual.
  3. MFA's current state is reconciled with commit `e928dbd` and is not restored or enforced without a new scope decision.
  4. OAuth-state and session-management UI constraints have an explicit future/deferred/approved-scope disposition before they can enter a remediation plan.
**Plans**: TBD
**UI hint**: yes

### Phase 4: Access-Boundary Reconciliation
**Goal**: Reviewers can see whether auth-related authorization boundaries protect contract signing, file uploads, and invitations, and can use a complete decision-ready constraint register.
**Depends on**: Phase 1, Phase 2, Phase 3
**Requirements**: ACCESS-01, TRIAGE-01
**Success Criteria** (what must be TRUE):
  1. A reviewer can find evidence for contract-signing, project-file-upload, and invitation resend/revoke authorization checks, including the actor and resource boundary each protects.
  2. All 35 imported constraints have exactly one evidence-linked disposition in `REQUIREMENTS.md`: verified, partial, absent, superseded, deferred/future, or decision-needed.
  3. Every documented gap has a stated priority and scope decision—accept, defer, reject, or approve for a subsequent remediation plan—before that remediation is planned.
  4. The final report names evidence that was unavailable and does not make runtime, exploit, or credential-related claims beyond the recorded checks.
**Plans**: TBD

## Constraint Coverage

| Phase | Imported constraints covered |
|-------|------------------------------|
| Phase 1 | C25-C29, C32-C34 (8) |
| Phase 2 | C14-C24, C30-C31 (13) |
| Phase 3 | C01-C02, C05-C06, C08-C13 (10) |
| Phase 4 | C03-C04, C07, C35 (4) |

**Coverage check:** 35/35 staged constraints are assigned once. The six v1 verification/triage requirements are each assigned to exactly one phase.

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Current Authentication Journeys | 1/1 | Complete    | 2026-12-25 |
| 2. Shared Auth Experience & Onboarding | 0/TBD | Not started | - |
| 3. Authentication Safeguards | 0/TBD | Not started | - |
| 4. Access-Boundary Reconciliation | 0/TBD | Not started | - |
