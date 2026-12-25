---
phase: "01"
requirement: FLOW-01
status: current-state-evidence
manual-execution: blocked-pending-approved-prerequisites
---

# Current Authentication Journey Evidence

This record distinguishes static source inspection, manual observations, and automated document checks. It records current behavior for reviewer follow-up; static intent is not runtime proof. Manual rows follow D-01 through D-04: browser work requires an approved isolated non-production environment, category-only test accounts remain separate, mail evidence is captured without sensitive values, and missing prerequisites block only the affected row.

## Scope and evidence vocabulary

- **Static inspection:** a source-backed map of the route, UI, action, and intended state. It is not an executed result.
- **Manual:** a normal serial browser observation in an approved isolated environment. A row is `observed`, `blocked`, or `not-run` independently of other rows.
- **Automated:** local document validation only; it does not exercise an application journey.
- Sensitive values are excluded: no credentials, account identifiers, OTP values, reset URLs, or tokenized links are recorded.

## Login

Constraints: FLOW-01, C25, C34. D-01 requires the isolated host before browser work; D-02 keeps the designated returning-user category independent of sign-up; D-04 requires row-level blockers while static review continues.

### Static inspection

- **Entry state:** `/login` renders `LoginForm`, which renders `LoginFormFields` for email/password submission. [VERIFIED: src/app/(auth)/login/page.tsx:1-10] [VERIFIED: src/features/auth/components/Login/LoginForm.tsx:17-21] [VERIFIED: src/features/auth/components/Login/LoginFormFields.tsx:33-89]
- **Handoff:** `useLoginForm` validates through the login schema, sends form data to `loginAction`, maps field errors, and exposes pending state. [VERIFIED: src/features/auth/components/Login/useLoginForm.ts:8-52]
- **Success state:** static action intent is to redirect a user with organization context to `/dashboard`; without membership it redirects to `/onboarding`. [VERIFIED: src/features/auth/server/actions.ts:104-115]
- **Ordinary error state:** schema failures return field errors; provider failure returns an invalid-credentials message; the fields component presents `state.error` and pending copy. [VERIFIED: src/features/auth/server/actions.ts:55-62] [VERIFIED: src/features/auth/server/actions.ts:84-95] [VERIFIED: src/features/auth/components/Login/LoginFormFields.tsx:103-135]
- **Transition state:** the intended post-login destination is selected by organization context in `loginAction`; this has not been manually observed. [VERIFIED: src/features/auth/server/actions.ts:104-115]

### Manual observation results

| Observation | Method | Environment | Account category | Result | Observed UI outcome | Blocker | Not-run reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| entry | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host was not confirmed or provided for this session (D-01). | — |
| success | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized designated returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |
| ordinary error | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized designated returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |
| transition | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized designated returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |

