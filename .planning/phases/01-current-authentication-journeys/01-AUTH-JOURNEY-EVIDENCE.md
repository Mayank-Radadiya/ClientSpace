---
phase: "01"
requirement: FLOW-01
status: current-state-evidence
manual-execution: blocked-pending-approved-prerequisites
---

# Current Authentication Journey Evidence

This record distinguishes static source inspection, manual observations, and automated document checks. Manual rows apply decisions D-01 through D-04 from the [phase context](../../../.planning/phases/01-current-authentication-journeys/01-CONTEXT.md). Each observation requires an approved isolated non-production environment and its designated test-account category. Mail evidence excludes sensitive values. Missing prerequisites block only the affected observations.

## Scope and evidence vocabulary

- **Static inspection:** a source-backed map of the route, UI, action, and intended state. It is not an executed result.
- **Manual:** a normal serial browser observation in an approved isolated environment. A row is `observed`, `blocked`, or `not-run` independently of other rows.
- **Automated:** local document validation only; it does not exercise an application journey.
- Sensitive values are excluded: no credentials, account identifiers, OTP values, reset URLs, or tokenized links are recorded.

The route and action references build on the [source research](../../../.planning/phases/01-current-authentication-journeys/01-RESEARCH.md). The [pattern map](../../../.planning/phases/01-current-authentication-journeys/01-PATTERNS.md) describes the evidence format and the [validation strategy](../../../.planning/phases/01-current-authentication-journeys/01-VALIDATION.md) defines the local document checks.

## Automated results

These are local evidence-document checks, not application journeys or browser tests. The existing `src/lib/auth/getCachedUser.test.ts` is mocked cache-test context and supplies **no journey coverage**; it was inspected, not run or represented as end-to-end proof.

| Check | Command | Final outcome |
| --- | --- | --- |
| Login state-row structure | `node -e '<01-01-PLAN.md Task 1 semantic Login validator>'` | PASS — `Login state rows valid` |
| Six-journey state-row structure and constraint coverage | `node -e '<01-01-PLAN.md Task 2 semantic six-journey validator>'` | PASS — `all state-level manual rows valid` |
| Final tracked-source, semantic-completeness, and disclosure check | `node -e '<01-01-PLAN.md Task 3 semantic FLOW-01 validator>'` | PASS — `FLOW-01 state-level evidence valid` |
| Whitespace check | `git diff --check -- .planning/phases/01-current-authentication-journeys/01-AUTH-JOURNEY-EVIDENCE.md` | PASS on the final document revision. |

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

## Sign-up

Constraints: C26 and C34. D-01 requires an approved isolated host; D-02 reserves a fresh-signup category; D-03 requires environment email capture for delivery; D-04 keeps each prerequisite failure scoped to its row.

### Static inspection

- **Entry state:** `/sign-up` renders `SignupForm`, which places `SignUpFormFields` in the sign-up auth card. [VERIFIED: src/app/(auth)/sign-up/page.tsx:1-10] [VERIFIED: src/features/auth/components/SignUp/SignupForm.tsx:7-23]
- **Handoff:** `useSignUpForm` validates the name, email, password, and confirmation fields, then dispatches `signupAction` through action state. [VERIFIED: src/features/auth/components/SignUp/useSignUpForm.ts:7-55] [VERIFIED: src/features/auth/components/SignUp/SignUpFormFields.tsx:33-186]
- **Success state:** static action intent is to create the provider account and redirect to the signup verification route. [VERIFIED: src/features/auth/server/actions.ts:117-160]
- **Ordinary error state:** invalid fields map to field errors; an action failure is presented by the sign-up form. [VERIFIED: src/features/auth/server/actions.ts:121-149] [VERIFIED: src/features/auth/components/SignUp/SignUpFormFields.tsx:57-67] [VERIFIED: src/features/auth/components/SignUp/SignUpFormFields.tsx:171-185]
- **Transition state:** the intended next state is verification; delivery remains a separate, manually observable mail condition. [VERIFIED: src/features/auth/server/actions.ts:158-160]

### Manual observation results

| Observation | Method | Environment | Account category | Result | Observed UI outcome | Blocker | Not-run reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| entry | manual | No browser environment accessed | fresh signup | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host was not confirmed or provided for this session (D-01). | — |
| success | manual | No browser environment accessed | fresh signup | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized fresh-signup test account access were not confirmed or provided for this session (D-01, D-02). | — |
| ordinary error | manual | No browser environment accessed | fresh signup | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized fresh-signup test account access were not confirmed or provided for this session (D-01, D-02). | — |
| transition | manual | No browser environment accessed | fresh signup | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized fresh-signup test account access were not confirmed or provided for this session (D-01, D-02). | — |
| mail delivery | manual | No browser environment accessed | fresh signup | blocked | No environment email-capture UI observed. | Approved isolated non-production application host, authorized fresh-signup test account access, and environment email-capture access were not confirmed or provided for this session (D-01, D-02, D-03). | — |

## Verification / OTP

Constraint: C28. Verification depends on D-01’s isolated host, the relevant category account under D-02, and email capture under D-03; each unavailable prerequisite is isolated under D-04.

### Static inspection

- **Entry state:** `/verify` requires `email` and `type` parameters and otherwise displays an invalid-request message before rendering `VerifyOtpForm`. [VERIFIED: src/app/(auth)/verify/page.tsx:16-38]
- **Handoff:** `VerifyOtpForm` binds `verifyOtpAction` and `resendOtpAction`, collects the OTP value, and presents action or token field errors. [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:26-39] [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:116-225]
- **Success state:** static action intent is to redirect a recovery verification to `/update-password` and a signup verification to `/dashboard`. [VERIFIED: src/features/auth/server/actions.ts:252-287]
- **Ordinary error state:** schema, rate-limit, or provider errors are returned by the action and displayed by the form. [VERIFIED: src/features/auth/server/actions.ts:256-280] [VERIFIED: src/features/auth/components/verify/VerifyOtpForm.tsx:151-173]
- **Transition state:** resend is a distinct static action returning success or an error; it is not proof of mail delivery. [VERIFIED: src/features/auth/server/actions.ts:289-327]

### Manual observation results

| Observation | Method | Environment | Account category | Result | Observed UI outcome | Blocker | Not-run reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| entry | manual | No browser environment accessed | verification-eligible account | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized verification-eligible test account access were not confirmed or provided for this session (D-01, D-02). | — |
| success | manual | No browser environment accessed | verification-eligible account | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host, authorized verification-eligible test account access, and environment email-capture access for a valid verification message were not confirmed or provided for this session (D-01, D-02, D-03). | — |
| ordinary error | manual | No browser environment accessed | verification-eligible account | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized verification-eligible test account access were not confirmed or provided for this session (D-01, D-02). | — |
| transition | manual | No browser environment accessed | verification-eligible account | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host, authorized verification-eligible test account access, and environment email-capture access for a valid verification message were not confirmed or provided for this session (D-01, D-02, D-03). | — |
| mail delivery | manual | No browser environment accessed | verification-eligible account | blocked | No environment email-capture UI observed. | Approved isolated non-production application host, authorized verification-eligible test account access, and environment email-capture access were not confirmed or provided for this session (D-01, D-02, D-03). | — |

## Forgot password

Constraint: C27. D-01 and the designated returning-user category in D-02 gate browser submission; D-03 separately gates recovery-message delivery; D-04 preserves these as per-row blockers.

### Static inspection

- **Entry state:** `/forgot-password` renders `ForgotPasswordForm`, including the email field and return-to-login link. [VERIFIED: src/app/(auth)/forgot-password/page.tsx:1-15] [VERIFIED: src/features/auth/components/forgot-password/ForgotPasswordForm.tsx:123-204]
- **Handoff:** the form binds `resetPasswordAction` through action state and displays field, action, pending, and success states. [VERIFIED: src/features/auth/components/forgot-password/ForgotPasswordForm.tsx:47-53] [VERIFIED: src/features/auth/components/forgot-password/ForgotPasswordForm.tsx:145-192]
- **Success state:** static action intent is to request provider recovery mail and redirect to verification with recovery type. [VERIFIED: src/features/auth/server/actions.ts:163-200]
- **Ordinary error state:** invalid input, rate-limit, or provider errors return through the action and the form has matching error presentation. [VERIFIED: src/features/auth/server/actions.ts:167-189] [VERIFIED: src/features/auth/components/forgot-password/ForgotPasswordForm.tsx:145-174]
- **Transition state:** the intended route is recovery verification; mail delivery is separately unverified. [VERIFIED: src/features/auth/server/actions.ts:198-200]

### Manual observation results

| Observation | Method | Environment | Account category | Result | Observed UI outcome | Blocker | Not-run reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| entry | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host was not confirmed or provided for this session (D-01). | — |
| success | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized designated returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |
| ordinary error | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized designated returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |
| transition | manual | No browser environment accessed | designated returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host, authorized designated returning-user test account access, and environment email-capture access for a recovery message were not confirmed or provided for this session (D-01, D-02, D-03). | — |
| mail delivery | manual | No browser environment accessed | designated returning-user | blocked | No environment email-capture UI observed. | Approved isolated non-production application host, authorized designated returning-user test account access, and environment email-capture access were not confirmed or provided for this session (D-01, D-02, D-03). | — |

## Update password

Constraint: C29. D-01, D-02, and D-03 require an approved recovery context before a password update is observed; D-04 makes those row-specific blockers.

### Static inspection

- **Entry state:** `/update-password` renders `UpdatePasswordForm` with new-password and confirmation fields. [VERIFIED: src/app/(auth)/update-password/page.tsx:1-15] [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:25-152]
- **Handoff:** the form uses `updatePasswordAction` through action state and presents field errors, action errors, pending copy, and a success message. [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:25-32] [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:154-203]
- **Success state:** static action intent is to update the provider password, invalidate cached user state when possible, and redirect to `/dashboard`. [VERIFIED: src/features/auth/server/actions.ts:203-250]
- **Ordinary error state:** schema failures and provider errors are returned to the form’s error displays. [VERIFIED: src/features/auth/server/actions.ts:207-229] [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:115-150] [VERIFIED: src/features/auth/components/UpdatePasswordForm.tsx:171-184]
- **Transition state:** recovery OTP static intent reaches this route; the callback can exchange an auth code and redirect only to a local next path or login on failure. [VERIFIED: src/features/auth/server/actions.ts:282-286] [VERIFIED: src/app/api/auth/callback/route.ts:18-58]

### Manual observation results

| Observation | Method | Environment | Account category | Result | Observed UI outcome | Blocker | Not-run reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| entry | manual | No browser environment accessed | recovery-authorized returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized recovery-authorized returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |
| success | manual | No browser environment accessed | recovery-authorized returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host, authorized recovery-authorized returning-user test account access, and a valid test recovery session were not confirmed or provided for this session (D-01, D-02, D-03). | — |
| ordinary error | manual | No browser environment accessed | recovery-authorized returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authorized recovery-authorized returning-user test account access were not confirmed or provided for this session (D-01, D-02). | — |
| transition | manual | No browser environment accessed | recovery-authorized returning-user | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host, authorized recovery-authorized returning-user test account access, and a valid test recovery session were not confirmed or provided for this session (D-01, D-02, D-03). | — |
| recovery mail/session | manual | No browser environment accessed | recovery-authorized returning-user | blocked | No environment email-capture UI or recovery-session UI observed. | Approved isolated non-production application host, authorized recovery-authorized returning-user test account access, and environment email-capture access or a valid test recovery session were not confirmed or provided for this session (D-01, D-02, D-03). | — |

## Onboarding

Constraints: C32 and C33. D-01 requires the isolated host; D-02 reserves an authenticated fresh-signup account with no organization; D-04 keeps the resulting manual blockers scoped while static inspection continues.

### Static inspection

- **Entry state:** `/onboarding` redirects an unauthenticated user to `/login`, redirects an existing membership to `/dashboard`, and otherwise renders `CreateOrganizationForm`. [VERIFIED: src/app/(auth)/onboarding/page.tsx:13-48]
- **Handoff:** `CreateOrganizationForm` holds the step state, sends name and type to `createOrganizationAction`, and returns server errors to the relevant step. [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:55-107] [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:226-237] [VERIFIED: src/features/onboarding/components/CreateOrgForm.tsx:389-417]
- **Success state:** static action intent is to create the organization, set the organization cookie, and redirect to the add-client onboarding route. [VERIFIED: src/features/onboarding/server/actions.ts:23-90]
- **Ordinary error state:** unauthenticated, validation, name-conflict, and general creation failures return descriptive action errors. [VERIFIED: src/features/onboarding/server/actions.ts:27-65]
- **Transition state:** the intended completed-workspace transition is `/onboarding/add-client`; this has not been manually observed. [VERIFIED: src/features/onboarding/server/actions.ts:78-90]

### Manual observation results

| Observation | Method | Environment | Account category | Result | Observed UI outcome | Blocker | Not-run reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| entry | manual | No browser environment accessed | fresh signup without organization | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authenticated fresh-signup test account without an organization were not confirmed or provided for this session (D-01, D-02). | — |
| success | manual | No browser environment accessed | fresh signup without organization | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authenticated fresh-signup test account without an organization were not confirmed or provided for this session (D-01, D-02). | — |
| ordinary error | manual | No browser environment accessed | fresh signup without organization | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authenticated fresh-signup test account without an organization were not confirmed or provided for this session (D-01, D-02). | — |
| transition | manual | No browser environment accessed | fresh signup without organization | blocked | No manual UI observed; browser work did not start. | Approved isolated non-production application host and authenticated fresh-signup test account without an organization were not confirmed or provided for this session (D-01, D-02). | — |
