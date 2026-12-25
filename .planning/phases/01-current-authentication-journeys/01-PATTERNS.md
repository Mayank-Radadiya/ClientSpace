# Phase 01: Current Authentication Journeys - Pattern Map

**Mapped:** 2026-12-25

**Files analyzed:** 1 planned documentation artifact

**Analogs found:** 1 / 1

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `.planning/phases/01-current-authentication-journeys/01-AUTH-JOURNEY-EVIDENCE.md` (name to be confirmed by plan) | documentation/evidence record | transform: static/manual/automated observations into reviewable results | `.planning/phases/01-current-authentication-journeys/01-VALIDATION.md` | role-match |

The phase inputs call for one evidence record with a section or row for each journey; they do not prescribe its exact filename. Use one stable phase-local Markdown file rather than changing application code, test infrastructure, or configuration.

## Pattern Assignments

### `.planning/phases/01-current-authentication-journeys/01-AUTH-JOURNEY-EVIDENCE.md` (documentation/evidence record, transform)

**Analog:** `.planning/phases/01-current-authentication-journeys/01-VALIDATION.md` (tracked source verified with `git ls-files`)

**Why this is the closest match:** It is the existing phase-local verification artifact. It defines the evidence fields planners must make visible—journey, method, environment/prerequisites, expected transition, observed result or specific blocker—and enforces a distinct static-evidence entry. It is a strategy/template rather than executed evidence; do not copy its `Pending` status as a result.

**Metadata and scope pattern** (lines 1-9):
```markdown
---
phase: "01"
slug: "current-authentication-journeys"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-25"
---

# Phase 1 — Validation Strategy
```

Copy the concise phase heading/frontmatter convention if the evidence artifact needs metadata. Keep it clearly marked as current-state verification, not remediation.

**Per-check completeness pattern** (Per-Task Verification Map):
```markdown
| Task | Requirement | Verification | Status |
|---|---|---|---|
| First journey | FLOW-01 | Verify the evidence document records the login entry, source handoff, expected transitions, and an observed result or named blocker. | Pending |
| Remaining journeys | FLOW-01 | Check that all six journeys have distinct records, method labels, evidence, and outcomes or blockers. | Pending |
| Evidence review | FLOW-01 | Check completeness, traceability, and whitespace. Confirm recorded observations contain neither secrets nor recovery codes or links. | Pending |
```

For the evidence record, use one section per journey. Keep the source handoff and expected states in a static subsection, with one manual row per observation. Follow the plan for the required states and row fields.

**Method, environment, and prerequisite pattern** (lines 12-20, 23-25):
```markdown
| Local verification | Document structure and references checked with shell commands |
| Browser verification | Manual in the approved isolated non-production environment |
| Estimated runtime | Local checks are immediate. Browser time depends on environment access and email delivery. |

- Record the applicable prerequisites and outcome at the time of each browser check.
```

For each executed or blocked browser observation, record the approved non-production environment by non-sensitive label/URL policy, the account category (fresh signup or designated returning user, never credentials), and whether email capture was available when required. Static entries should say `method: static` and must not claim browser execution.

**Per-journey manual boundary pattern** (lines 40-48):
```markdown
| Journey | What to observe | Prerequisites |
|---|---|---|
| Login | Submit valid test credentials and observe the destination for the returning account. Record ordinary field or credential errors if checked. | Isolated host, designated returning-user account |
| Sign-up | Submit the fresh test account details and observe the app transition to verification. Record mail delivery separately. | Isolated host and fresh signup account. Email capture for delivery evidence. |
| Verification | Follow the app’s verification flow and observe the next route. Record delivery and a successful or ordinary error outcome where available. | Isolated host, relevant test account, and captured verification message for the successful submission |
```

Use the remaining three rows in the same source (forgot password, update password, onboarding) as the prerequisite pattern. Keep mail delivery as a separate observation from an application transition, and never include an OTP, reset link, password, or account identifier.

**Blocker and evidence-source separation pattern** (Manual-Only Verifications and Validation Sign-Off):
```markdown
Run independent checks when a prerequisite is missing. Record a blocker and name the missing prerequisite for each affected browser observation. Keep a separate entry for static evidence.

- [ ] All six journeys have source references and a browser outcome or specific blocker.
- [ ] Methods, environments, and known gaps are recorded separately.
- [ ] Evidence excludes credentials, codes, and reset links.
```

Model a blocked result as `result: blocked` plus the exact unavailable prerequisite (`isolated host`, `fresh signup account`, `designated returning-user account`, or `environment email capture`). Do not make a phase-wide blocker hide unaffected static checks.

### Source-citation convention for the evidence record

**Source:** `.planning/phases/01-current-authentication-journeys/01-RESEARCH.md` (tracked source verified with `git ls-files`)

**Citation pattern** (Summary):
```markdown
The checkout provides static evidence for every required route, form, action, and login or signup hook. The graph matched the planning baseline at `33f16e3` and contained duplicate nodes from an earlier checkout. The citations below point to tracked files in the current checkout. [VERIFIED: graphify-out/GRAPH_REPORT.md:13-16]
```

**Journey handoff citation pattern** (Journey Handoff Map):
```markdown
| Login | `/login` renders `LoginForm`; that component renders `LoginFormFields`. [VERIFIED: src/app/(auth)/login/page.tsx:1-10] [VERIFIED: src/features/auth/components/Login/LoginForm.tsx:17-21] | `useLoginForm` binds `loginAction`, forwards email/password FormData, maps server field errors, and exposes pending state. [VERIFIED: src/features/auth/components/Login/useLoginForm.ts:18-52] | The action redirects to `"/dashboard"` with org context or `"/onboarding"` without it. [VERIFIED: src/features/auth/server/actions.ts:104-115] | The action returns `"Invalid email or password. Please try again."` for ordinary provider failure; the form displays `state.error` and pending copy. [VERIFIED: src/features/auth/server/actions.ts:84-95] [VERIFIED: src/features/auth/components/Login/LoginFormFields.tsx:103-135] | Manual check requires the isolated host and a designated returning-user account. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |
```

Use inline `[VERIFIED: path:line-line]` citations for static claims. Cite the route, form/component, hook when present, and action/onboarding handoff so a reviewer can locate discrepancies. Label observed browser facts as manual observations with their environment/method instead of attaching a source citation that could imply static proof.

## Shared Patterns

### Evidence status vocabulary

**Sources:** `.planning/ROADMAP.md` lines 30-34; `.planning/phases/01-current-authentication-journeys/01-CONTEXT.md` lines 16-21

Apply results at the observation level. Use separate sections for static inspection, browser observations, and automated checks. For each browser observation, record:

```markdown
Method: manual
Result: observed | blocked | not-run
Evidence: <visible outcome, exact missing prerequisite, or reason the check did not run>
```

The roadmap requires static inspection to be distinct from manual or automated execution; an unrun check must never be recorded as passing. Under D-04, preserve independently obtained static evidence while marking only the affected runtime observation as blocked.

### Expected versus observed states

**Source:** `.planning/ROADMAP.md` lines 30-34

For each journey, distinguish entry, success, ordinary error, and transition. Record mail delivery or recovery-session evidence separately where applicable. Each manual row can have its own result. Keep intended behavior and code citations in the static subsection.

### Sensitive-data exclusion

**Sources:** `.planning/phases/01-current-authentication-journeys/01-CONTEXT.md` line 20; `.planning/phases/01-current-authentication-journeys/01-VALIDATION.md` lines 54-58

Never place credentials, account identifiers, OTP values, or password-reset URLs in the evidence record. Record only that the expected message/delivery or subsequent app behavior was observed, when eligible.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| `.planning/phases/01-current-authentication-journeys/01-AUTH-JOURNEY-EVIDENCE.md` | documentation/evidence record | transform | No tracked completed per-journey evidence report exists. `01-VALIDATION.md` is the closest phase-local strategy/template and must be adapted into actual per-journey evidence. |

## Metadata

**Analog search scope:** `graphify-out/GRAPH_REPORT.md`, phase-local planning artifacts, `.planning/ROADMAP.md`, `.planning/REQUIREMENTS.md`, and `.planning/codebase/TESTING.md`

**Files scanned:** 5 tracked planning artifacts plus the supplied context and research inputs

**Pattern extraction date:** 2026-12-25

**Graph navigation note:** The mandated `graphify-out/GRAPH_REPORT.md` was read first. The configured Graphify CLI path points to a previous checkout. The mapper used the Graphify executable on PATH.
