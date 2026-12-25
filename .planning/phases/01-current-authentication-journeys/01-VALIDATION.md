---
phase: "01"
slug: "current-authentication-journeys"
status: validated
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-25"
---

# Phase 1 — Validation Strategy

## Test Infrastructure

| Property | Value |
|---|---|
| Local verification | Document structure and references checked with shell commands |
| Existing unit test | `src/lib/auth/getCachedUser.test.ts` exercises mocked cached-user behavior |
| Quick check | `git diff --check` and the evidence checks in the plan |
| Browser verification | Manual in the approved isolated non-production environment |
| Estimated runtime | Local checks are immediate. Browser time depends on environment access and email delivery. |

## Sampling Rate

- Verify the first journey record before recording the remaining journeys.
- Recheck the evidence document after editing it, then check all six journeys before phase verification.
- Record the applicable prerequisites and outcome at the time of each browser check.

## Per-Task Verification Map

| Task | Requirement | Verification | Status |
|---|---|---|---|
| 01-01-01 | FLOW-01 | Check the login source trace and the separate manual rows for entry, success, ordinary error, and transition. | Document check passed |
| 01-01-02 | FLOW-01 | Check all six journeys for distinct source traces and manual rows, including mail delivery and recovery session where applicable. | Document check passed |
| 01-01-03 | FLOW-01 | Check provenance, source paths, and row completeness. Review the evidence for secrets, recovery codes, and reset links. | Document check passed |

## Wave 0 Requirements

The existing repository tools cover local document checks. Record the environment, test account, and email capture prerequisites for each browser check as part of the work.

## Manual-Only Verifications

| Journey | What to observe | Prerequisites |
|---|---|---|
| Login | Submit valid test credentials and observe the destination for the returning account. Record ordinary field or credential errors if checked. | Isolated host, designated returning-user account |
| Sign-up | Submit the fresh test account details and observe the app transition to verification. Record mail delivery separately. | Isolated host and fresh signup account. Email capture for delivery evidence. |
| Verification | Follow the app’s verification flow and observe the next route. Record delivery and a successful or ordinary error outcome where available. | Isolated host, relevant test account, and captured verification message for the successful submission |
| Forgot password | Request recovery for the designated account and observe the app’s response. Record email delivery separately. | Isolated host and returning-user account. Email capture for delivery evidence. |
| Update password | Complete the authorized recovery flow and observe the update form’s outcome and destination. | Isolated host, designated returning-user account, and access to a recovery message or a valid test recovery session |
| Onboarding | Trace the existing steps and observe the workspace-creation transition when the test account can complete the flow. | Isolated host and fresh signup account with an authenticated session and no organization |

Run independent checks when a prerequisite is missing. Record each manual observation as `observed`, `blocked`, or `not-run`. An observed row records the visible outcome with a non-sensitive environment label and account category. A blocked row names the missing prerequisite. A not-run row gives its reason. Keep source citations in the static record.

## Validation Sign-Off

- [x] Local evidence checks ran at each plan task and passed again on the final record.
- [x] All six journeys have source references and a status for each planned browser observation.
- [x] Methods, environments, and known gaps are recorded separately.
- [x] The evidence review and local disclosure check found no credentials, codes, or reset links.

The automated checks cover the evidence document. All 28 browser observations are blocked pending the approved environment and applicable account, mail, or recovery-session access. Runtime validation remains manual.

## Validation Audit 2026-12-25

| Metric | Count |
|---|---|
| Document checks passed | 3 |
| Manual observations blocked | 28 |
| Browser observations recorded | 0 |
