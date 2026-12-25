# Phase 01: Current Authentication Journeys - Research

**Researched:** 2026-12-25

**Domain:** Verification-only authentication journey evidence (FLOW-01)

**Confidence:** HIGH for static source mapping; LOW for unexecuted runtime behavior

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** Use an existing isolated non-production environment for browser checks. Confirm the environment is available and isolated before running a browser check that creates or changes data.
- **D-02:** Use a fresh signup account and a separate designated returning-user account. Use the signup account for the new-user path and keep returning-user checks independent of signup success.
- **D-03:** Obtain verification codes and password reset emails from the environment’s email capture tool when it is available. Record whether the expected message and subsequent app behavior were observed. Keep codes and reset links out of the evidence record.
- **D-04:** Continue static review and any browser checks whose prerequisites are available. Mark each affected check as blocked when its environment, account, or email capture prerequisite is missing. Name the missing prerequisite and distinguish source inspection from executed results.

### the agent's Discretion

No separate discretion section is present in CONTEXT.md. The phase may choose the evidence-record layout, provided it preserves the locked decisions above. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:13-23]

### Deferred Ideas (OUT OF SCOPE)

None raised during this discussion.
</user_constraints>

## Project Constraints (from AGENTS.md)

- Read `graphify-out/GRAPH_REPORT.md` before repository discovery; use Graphify queries for architectural navigation. [VERIFIED: AGENTS.md:5-16]
- Prefer the graph rather than raw cross-module searches, and do not read more than three discovery files when the graph can answer the question. [VERIFIED: AGENTS.md:26-29]
- Synchronize Graphify after modifying code files; this phase changes only planning documentation, not code. [VERIFIED: AGENTS.md:18-24]

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| FLOW-01 | A reviewer can obtain documented static and, when a safe environment is available, manual check results for login, sign-up, verification/OTP, forgot-password, update-password, and onboarding journeys, including their form, action, and hook handoffs. | The six static route-to-action maps, ordinary error evidence, environment gates, and validation boundaries below. [VERIFIED: .planning/REQUIREMENTS.md:13-14] |

## Summary

Phase 1 records evidence of current authentication behavior. The roadmap requires a result per journey, with entry, success, error, and transition states. Record source inspection, manual observations, and automated results separately. [VERIFIED: .planning/ROADMAP.md:26-35]

The checkout provides static evidence for every required route, form, action, and login or signup hook. The graph matched the planning baseline at `33f16e3` and contained duplicate nodes from an earlier checkout. The citations below point to tracked files in the current checkout. [VERIFIED: graphify-out/GRAPH_REPORT.md:13-16]

Research recorded static evidence only. The environment address, account access, and email capture availability remain unconfirmed. Recheck each prerequisite at execution and mark affected manual observations **blocked** until their prerequisites are available. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21]

Create one evidence record for each journey with static source citations. Confirm the isolated environment and the account needed by each browser observation. Confirm email capture for observations that depend on captured mail. Continue independent checks and name the prerequisite for each blocked observation per D-04.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Login and sign-up entry/forms | Browser / Client | API / Backend | Client fields invoke their hooks; the hooks dispatch server actions. [VERIFIED: src/features/auth/components/Login/useLoginForm.ts:18-44] [VERIFIED: src/features/auth/components/SignUp/useSignUpForm.ts:18-45] |
| Credential, recovery, OTP, and password operations | API / Backend | External auth provider | `src/features/auth/server/actions.ts` validates form data, invokes the provider client, returns error state, or redirects. [VERIFIED: src/features/auth/server/actions.ts:51-328] |
| Onboarding entry and completed-workspace transition | Frontend Server (SSR) | Browser / Client | The page redirects unauthenticated/existing-org users and otherwise renders the client-side organization controller. [VERIFIED: src/app/(auth)/onboarding/page.tsx:13-48] |
| Manual evidence capture | External test environment | Browser / Client | Confirm the isolated host and relevant account for each check. Email capture is required for mail-dependent observations. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |

## Standard Stack

### Core

| Library / facility | Version | Purpose in this phase | Why standard here |
|--------------------|---------|-----------------------|-------------------|
| Existing Next.js application | `16.1.6` | Hosts the already-implemented routes under review. | This is the approved current baseline; Phase 1 does not install or upgrade packages. [VERIFIED: package.json:67-67] [VERIFIED: .planning/STATE.md:59-63] |
| Existing Vitest script | `4.1.7` | Maps the existing unit-test boundary only. | It is not evidence that any FLOW-01 journey ran. [VERIFIED: package.json:16-18] [VERIFIED: package.json:94-106] |

### Supporting

No new package, test framework, browser runner, email tool, or implementation library is recommended. This phase records existing evidence only. [VERIFIED: .planning/STATE.md:59-63]

**Installation:** None — package installation is out of scope.

## Architecture Patterns

### System Architecture Diagram

```text
Reviewer evidence record
        |
        +--> Static inspection: route page --> form/component --> hook (where present)
        |                              --> server action --> returned error or redirect
        |
        +--> Manual check (only if D-01..D-03 confirmed)
                                     |
                                     +--> isolated host + separate test account
                                     +--> email capture for OTP/reset delivery
                                     +--> observed state recorded without code/link values
        |
        +--> Prerequisite unavailable --> record BLOCKED + exact missing prerequisite
```

### Recommended Evidence Structure

Use a single row or section per journey containing: method (`static`, `manual`, or `automated`), environment, entry state, submitted data category (never the value), expected transition, ordinary error observation, form/action/hook handoff citations, result, and blocker. The roadmap explicitly requires this method distinction and forbids representing an unrun test as passing. [VERIFIED: .planning/ROADMAP.md:30-34]

### Journey Handoff Map

| Journey | Static entry and form | Action / hook handoff | Static success transition | Ordinary error evidence | Manual eligibility |
|---------|-----------------------|-----------------------|---------------------------|-------------------------|-------------------|
| Login | `/login` renders `LoginForm`; that component renders `LoginFormFields`. [VERIFIED: src/app/(auth)/login/page.tsx:1-10] [VERIFIED: src/features/auth/components/Login/LoginForm.tsx:17-21] | `useLoginForm` binds `loginAction`, forwards email/password FormData, maps server field errors, and exposes pending state. [VERIFIED: src/features/auth/components/Login/useLoginForm.ts:18-52] | The action redirects to `"/dashboard"` with org context or `"/onboarding"` without it. [VERIFIED: src/features/auth/server/actions.ts:104-115] | The action returns `"Invalid email or password. Please try again."` for ordinary provider failure; the form displays `state.error` and pending copy. [VERIFIED: src/features/auth/server/actions.ts:84-95] [VERIFIED: src/features/auth/components/Login/LoginFormFields.tsx:103-135] | Manual check requires the isolated host and a designated returning-user account. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |
| Sign-up | `/sign-up` renders `SignupForm`, which renders `SignUpFormFields`. [VERIFIED: src/app/(auth)/sign-up/page.tsx:1-10] [VERIFIED: src/features/auth/components/SignUp/SignupForm.tsx:17-21] | `useSignUpForm` binds `signupAction`, forwards name/email/password/confirmPassword, maps field errors, and exposes pending state. [VERIFIED: src/features/auth/components/SignUp/useSignUpForm.ts:18-54] | The action redirects to `"/verify?type=signup&email=" + encodeURIComponent(parsed.data.email)`. [VERIFIED: src/features/auth/server/actions.ts:151-160] | Provider errors return as `error.message`; the form renders `state.error` and `"Creating account..."` while pending. [VERIFIED: src/features/auth/server/actions.ts:147-149] [VERIFIED: src/features/auth/components/SignUp/SignUpFormFields.tsx:153-185] | Manual check requires the isolated host, a fresh signup account, and mail capture for the verification message. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |
| Verification / OTP | `/verify` requires `email` and `type`; it otherwise renders the visible missing-parameter error. [VERIFIED: src/app/(auth)/verify/page.tsx:16-36] | `VerifyOtpForm` binds `verifyOtpAction` and `resendOtpAction`; it passes the email, type, and 8-character token. [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:26-39] [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:116-189] | The verified union is `"signup" | "recovery"`; recovery redirects to `"/update-password"`, otherwise to `"/dashboard"`. [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:19-22] [VERIFIED: src/features/auth/server/actions.ts:282-286] | The component visibly renders action and token-field errors, and resend errors. [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:151-172] [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:201-224] | Manual check requires an emitted code from approved capture; do not record the code. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:18-21] |
| Forgot password | `/forgot-password` renders `ForgotPasswordForm`. [VERIFIED: src/app/(auth)/forgot-password/page.tsx:1-14] | The form binds `resetPasswordAction` with `useActionState`. [VERIFIED: src/features/auth/components/forgot-password/ForgotPasswordForm.tsx:47-53] | The action redirects to `"/verify?type=recovery&email=" + encodeURIComponent(parsed.data.email)`. [VERIFIED: src/features/auth/server/actions.ts:191-200] | Email field errors and `state.error` are rendered; a static success branch reads `"Check your email for the reset link!"`. [VERIFIED: src/features/auth/components/forgot-password/ForgotPasswordForm.tsx:123-191] | Manual delivery/transition confirmation requires the isolated host, appropriate test account, and mail capture. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |
| Update password | `/update-password` renders `UpdatePasswordForm`. [VERIFIED: src/app/(auth)/update-password/page.tsx:1-14] | The form binds `updatePasswordAction`; it renders password, confirm-password, general, and pending states. [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:25-32] [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:101-185] | The action calls `updateUser` then redirects to `"/dashboard"`. [VERIFIED: src/features/auth/server/actions.ts:216-250] | Provider failure returns `error.message`; form-level and field-level display code exists. [VERIFIED: src/features/auth/server/actions.ts:222-229] [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:115-185] | Manual confirmation requires the recovery-derived session/OTP, so it also depends on host, account, and mail capture. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |
| Onboarding | `/onboarding` redirects unauthenticated users to `"/login"`, existing-org users to `"/dashboard"`, otherwise renders `CreateOrganizationForm`. [VERIFIED: src/app/(auth)/onboarding/page.tsx:13-48] | The client controller binds `createOrganizationAction`, uses local `step`, and returns to the affected step on field errors. [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:55-81] | The controller steps through welcome, name, and type; success sets `"has_org"` and redirects to `"/onboarding/add-client"`. [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:120-177] [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:269-417] [VERIFIED: src/features/onboarding/server/actions.ts:78-90] | The server returns unauthenticated, validation, name-conflict, and general errors; the component displays `state.error` and field errors. [VERIFIED: src/features/onboarding/server/actions.ts:33-64] [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:65-73] [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:108-117] | Manual check requires the isolated host and an account safe for disposable organization data. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |

### Anti-Patterns to Avoid

- **Treating redirects as runtime proof:** source routes show intended control flow only; record them as static evidence until a safe manual observation occurs. [VERIFIED: .planning/ROADMAP.md:30-34]
- **Sharing test identities between new and returning paths:** D-02 requires a fresh sign-up account and a separate designated returning-user account. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:18-19]
- **Capturing credentials, OTPs, or reset links:** D-03 explicitly excludes codes and reset links from the evidence record. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:20-20]
- **Converting a historical UI target into implementation work:** Phase 1 is evidence and triage only; no code or configuration changes are authorized. [VERIFIED: .planning/STATE.md:59-63]

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Journey evidence | New auth forms, browser harnesses, accounts, or email infrastructure | A documented static map plus approved manual checks when prerequisites exist | FLOW-01 requests verification/triage, not remediation or test-infrastructure construction. [VERIFIED: .planning/REQUIREMENTS.md:13-14] [VERIFIED: .planning/STATE.md:59-63] |
| Runtime result classification | A vague “works” conclusion | `static`, `manual`, `automated`, or `blocked` evidence labels | The roadmap requires method separation and prohibits reporting unrun tests as passing. [VERIFIED: .planning/ROADMAP.md:30-34] |

## Common Pitfalls

### Pitfall 1: Mistaking the existing unit test for FLOW-01 coverage

**What goes wrong:** A passing `npm test` is reported as proof of a login, OTP, reset, update-password, or onboarding journey.

**Why it happens:** The repository’s sole mapped test mocks Redis and Supabase for cached-user behavior rather than exercising browser or integration paths. [VERIFIED: .planning/codebase/TESTING.md:9-13] [VERIFIED: src/lib/auth/getCachedUser.test.ts:6-82]

**How to avoid:** Record it only as existing mocked unit-regression evidence; do not execute it in this research phase.

**Warning signs:** The evidence record has a test command but lacks a route, safe environment, account role, and observed UI state.

### Pitfall 2: Marking blocked mail-dependent checks as failed

**What goes wrong:** OTP, recovery, and update-password results are classified without a confirmed capture tool.

**Why it happens:** Those routes expose static transitions, but delivery and session behavior are runtime facts. [VERIFIED: src/features/auth/server/actions.ts:158-160] [VERIFIED: src/features/auth/server/actions.ts:198-200]

**How to avoid:** Mark the check `blocked` and name the missing host, account, or capture prerequisite under D-04. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:21-21]

## Code Examples

No product-code example is appropriate: the phase must not change product code or configuration. The evidence workflow above is the implementation-ready pattern for planning. [VERIFIED: .planning/STATE.md:59-63]

## State of the Art

No stack migration or replacement is in scope. The state to document is the current Next.js `16.1.6` checkout, not the historical Next.js 15 plan reference. [VERIFIED: package.json:67-67] [VERIFIED: .planning/STATE.md:61-63]

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | An isolated non-production host will become available for browser checks. | Environment Availability | Manual evidence cannot be collected; checks remain blocked. [ASSUMED] |
| A2 | A fresh sign-up account, a separate returning-user account, and mail capture can be provisioned without altering production data. | Journey Handoff Map | Required paths cannot be safely observed. [ASSUMED] |

## Open Questions

1. **Which isolated host is approved for manual verification?**
   - What we know: the environment address is still unconfirmed. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:65-70]
   - What's unclear: host URL and isolation confirmation.
   - Recommendation: do not begin any browser check until D-01 is positively recorded.
2. **Which accounts and capture tool are approved?**
   - What we know: D-02 and D-03 require separate accounts and environment mail capture. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:18-20]
   - What's unclear: their availability and operator access.
   - Recommendation: retain `blocked` status for affected observations and record the exact missing item.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Isolated non-production host | All browser/manual journeys | Unconfirmed | — | Static evidence only; mark manual checks blocked. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21] |
| Fresh signup + designated returning-user accounts | Sign-up, login, onboarding, recovery checks | Unconfirmed | — | Do not reuse accounts; retain blocked status. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:18-19] |
| Environment email capture | OTP, forgot-password, update-password | Unconfirmed | — | Static transition evidence only; do not inspect real mailboxes. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:20-21] |
| Existing Vitest command | Mapping existing unit-test boundary | Installed by repository manifest | `4.1.7` | Do not run in this phase; source inspection establishes its limited scope. [VERIFIED: package.json:16-18] [VERIFIED: package.json:94-106] |

Static tracing can proceed independently. For each unavailable prerequisite, preserve the static result and record a blocker for the affected runtime observation. Ordinary login can run while email capture is unavailable if the isolated host and returning-user account are confirmed.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest `4.1.7`; existing unit test is mocked. [VERIFIED: package.json:94-106] [VERIFIED: src/lib/auth/getCachedUser.test.ts:6-82] |
| Config file | No explicit `vitest.config.*` was mapped. [VERIFIED: .planning/codebase/TESTING.md:9-13] |
| Local documentation check | `test -f .planning/phases/01-current-authentication-journeys/01-RESEARCH.md` |
| Existing test command | `npm test` (`vitest run`) — mapping only; do **not** run as part of this research or report a result. [VERIFIED: package.json:16-18] |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FLOW-01 | Six source-backed route/form/action/handoff records exist. | static documentation review | `test -f .planning/phases/01-current-authentication-journeys/01-RESEARCH.md` | ✅ |
| FLOW-01 | Existing cache unit-test boundary is identified without claiming journey coverage. | static source review | `sed -n '1,82p' src/lib/auth/getCachedUser.test.ts` | ✅ |
| FLOW-01 | User-visible success/error/transition behavior is observed in a safe environment. | manual-only | Confirm the prerequisites for each observation. Record a blocker for each affected observation whose prerequisite is unavailable. | No journey E2E suite [VERIFIED: .planning/codebase/TESTING.md:99-107] |

### Evidence Coverage

- **Static:** Complete route/form/action/handoff and ordinary error map for all six journeys.
- **Automated:** Existing mocked cached-user test is supporting regression evidence only; it covers none of the six end-to-end journeys. [VERIFIED: .planning/codebase/TESTING.md:11-13] [VERIFIED: src/lib/auth/getCachedUser.test.ts:28-82]
- **Manual:** Pending. Evaluate host, account, and email capture requirements for each observation. Record a blocker only for the affected checks. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21]

### Sampling Rate

- **Per documentation task:** recheck the static citations in the journey table.
- **Per manual observation:** record one isolated-host result only after prerequisites are confirmed.
- **Phase gate:** each journey has a static result and either a manual result or a named blocker; no product-code change accompanies the gate. [VERIFIED: .planning/ROADMAP.md:30-34]

### Wave 0 Gaps

The phase can verify its documentation with local commands and use manual checks for user-visible behavior. Record host, account, and email capture readiness per observation. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:16-21]

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Verification boundary |
|---------------|---------|-----------------------|
| V2 Authentication | yes | Record visible login, sign-up, OTP, recovery, and update-password outcomes; do not probe or exploit them. [VERIFIED: .planning/ROADMAP.md:26-34] |
| V3 Session Management | yes | Observe only approved normal transitions that depend on a valid recovery/OTP session. [VERIFIED: src/features/auth/server/actions.ts:282-286] |
| V4 Access Control | yes | Record the onboarding unauthenticated and existing-membership redirects as static evidence; no authorization bypass testing. [VERIFIED: src/app/(auth)/onboarding/page.tsx:19-43] |
| V5 Input Validation | yes | Record ordinary client/server field-error presentation from source and, when eligible, normal invalid-input observations. [VERIFIED: src/features/auth/components/Login/useLoginForm.ts:20-32] [VERIFIED: src/features/auth/server/actions.ts:55-62] |
| V6 Cryptography | no | No cryptographic change, review, or testing is within FLOW-01. [VERIFIED: .planning/REQUIREMENTS.md:13-14] |

### Known Threat Patterns for This Verification Phase

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Sensitive test artifacts in a report | Information Disclosure | Record delivery/transition observations only; omit OTP codes and reset links. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:20-20] |
| Runtime claims without controlled evidence | Tampering | Use static/manual/automated/blocked labels and name unavailable prerequisites. [VERIFIED: .planning/phases/01-current-authentication-journeys/01-CONTEXT.md:21-21] |

## Sources

### Primary (HIGH confidence)

- `graphify-out/GRAPH_REPORT.md` — graph freshness, community/god-node map, and stale Downloads-root duplication warning.
- `.planning/phases/01-current-authentication-journeys/01-CONTEXT.md` — locked D-01 through D-04 decisions and Phase 1 handoff targets.
- `.planning/ROADMAP.md` and `.planning/REQUIREMENTS.md` — FLOW-01 goal, success criteria, and mapped constraints C25-C29/C32-C34.
- `src/app/(auth)/*/page.tsx`, `src/features/auth/**`, and `src/features/onboarding/**` — static route, component, hook, action, transition, and UI-state evidence cited inline.
- `package.json`, `.planning/codebase/TESTING.md`, and `src/lib/auth/getCachedUser.test.ts` — test boundary evidence cited inline.

### Secondary (MEDIUM confidence)

None — no external documentation was required for this repository-grounded, verification-only phase.

### Tertiary (LOW confidence)

None — runtime availability is intentionally recorded as an assumption or blocker, not inferred.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — read directly from the tracked manifest and test mapping.
- Architecture: HIGH — each journey map is backed by opened tracked route, form/hook, and action sources.
- Pitfalls: HIGH — derived from locked context decisions and the roadmap’s evidence requirements.
- Runtime outcomes: LOW — no service, account, mailbox, or browser flow was accessed.

**Research date:** 2026-12-25

**Valid until:** Static mappings remain valid until the auth routes/forms/actions change; re-check Graphify and cited files before manual execution.
