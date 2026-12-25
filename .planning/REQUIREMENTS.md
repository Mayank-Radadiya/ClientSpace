# Requirements: ClientSpace

**Defined:** 2026-12-25

**Core Value:** People can enter only the ClientSpace workspace and resources they are entitled to use through understandable, evidence-backed authentication and access journeys.

## Scope Note

This milestone covers verification and triage of the 35 constraints in `.planning/intel/constraints.md`. Record the stated evidence before marking a requirement complete. Label observations from the graph and Git history as static evidence.

## v1 Requirements

### Current Authentication Journeys

- [x] **FLOW-01**: A reviewer can obtain documented static and, when a safe environment is available, manual check results for login, sign-up, verification/OTP, forgot-password, update-password, and onboarding journeys, including their form, action, and hook handoffs. *(Verification/triage; staged constraints C25-C29, C32-C34.)*

### Shared Auth Experience

- [ ] **UX-01**: A reviewer can determine the current state, use, and discrepancy disposition of the imported auth design tokens, shared components, auth layout, and `AuthCard` without treating their historical plan as a build order. *(Verification/triage; staged constraints C14-C24, C30-C31.)*

### Authentication Safeguards

- [ ] **AUTH-SEC-01**: A reviewer can inspect and record evidence for rate limiting/blocklist groundwork, CSP and headers, password validation, internal-secret comparison, auth audit events, account lockout, and legacy limiter retirement. *(Verification/triage; staged constraints C01-C02, C05-C06, C08-C09, C13.)*
- [ ] **AUTH-SEC-02**: A reviewer can distinguish the current state and approved scope of MFA, OAuth-state infrastructure, and session-management UI, including the effect of the historic MFA removal. *(Verification/triage; staged constraints C10-C12.)*

### Cross-Product Access Boundaries

- [ ] **ACCESS-01**: A reviewer can inspect and record authorization evidence for token-based contract signing, non-owner/non-admin file uploads, and invitation resend/revoke actions. *(Verification/triage; staged constraints C03-C04, C07.)*

### Reconciliation Gate

- [ ] **TRIAGE-01**: Before any remediation plan is created, each imported constraint has one evidence-backed disposition, and every documented gap has an explicit priority and scope decision. *(Verification/triage; staged constraint C35 and user-approved milestone success measure.)*

## v2 Requirements

None. Future implementation ideas remain out of scope rather than being promoted from historical planning material.

## Out of Scope

| Feature | Reason |
|---------|--------|
| Automatic MFA restoration | `e928dbd` removed enforcement/setup; implementation requires renewed approval after verification. |
| OAuth implementation | The staged source explicitly says OAuth is not currently implemented and needs no present code changes. |
| Session-management UI implementation | The staged source marks it deferred; this milestone only determines its disposition. |
| Auth remediation implementation | Scope requires an evidence, priority, and decision gate first. |
| Unrelated ClientSpace feature work | The approved milestone is constrained to auth UX/hardening and auth-related access boundaries. |

## Constraint Disposition Register

The IDs below follow the order of the 35 entries staged in `.planning/intel/constraints.md`. Pending verification means that the phase still needs to gather evidence.

Phase 1 recorded source evidence for C25–C29 and C32–C34. Those eight entries have a [current source trace and per-observation browser blockers](phases/01-current-authentication-journeys/01-AUTH-JOURNEY-EVIDENCE.md). Phase 4 will consolidate the final dispositions.

| Constraint | Imported constraint | Requirement / Phase | Baseline disposition | Evidence available now / next check |
|------------|---------------------|---------------------|----------------------|-------------------------------------|
| C01 | Upstash Redis auth rate limiting and JWT blocklist groundwork | AUTH-SEC-01 / Phase 3 | Pending current-state verification | Staged source; graph locates auth actions, `src/lib/rateLimit.ts`, and `src/lib/redis.ts`; controlled flow evidence pending. |
| C02 | CSP hardening and security headers | AUTH-SEC-01 / Phase 3 | Pending current-state verification | Staged source; response-header/static configuration review pending. |
| C03 | Contract-signing token, signer-email, rate-limit, and expiry protections | ACCESS-01 / Phase 4 | Pending boundary verification | Staged source; graph locates public signing and contract modules; authorization evidence pending. |
| C04 | Project-membership check for file upload | ACCESS-01 / Phase 4 | Pending boundary verification | Staged source; graph connects file actions, portal upload, session context, memberships, and RLS. |
| C05 | Password special-character validation without an allowlist restriction | AUTH-SEC-01 / Phase 3 | Pending current-state verification | Staged source; graph locates auth schemas and auth actions. |
| C06 | Timing-safe internal API secret comparison | AUTH-SEC-01 / Phase 3 | Pending current-state verification | Staged source; targeted internal API comparison review pending. |
| C07 | Authorized resend/revoke invitation actions | ACCESS-01 / Phase 4 | Pending boundary verification | Staged source; graph locates invitation schema and client action paths; behavior evidence pending. |
| C08 | Append-only auth audit log and login/logout logging | AUTH-SEC-01 / Phase 3 | Pending current-state verification | Staged source; graph locates `src/lib/authAudit.ts`, auth actions, and database schema. |
| C09 | Account lockout pre-check, recording, clear-on-success flow | AUTH-SEC-01 / Phase 3 | Pending current-state verification | Staged source; graph locates lockout functions in `src/lib/rateLimit.ts` and auth actions. |
| C10 | MFA/TOTP enforcement for owner/admin | AUTH-SEC-02 / Phase 3 | Decision-sensitive; verify current state before any proposal | `e928dbd` removed MFA enforcement/setup; no automatic restoration is authorized. |
| C11 | Future OAuth-state nonce infrastructure | AUTH-SEC-02 / Phase 3 | Future/no implementation action unless scope changes | Staged source explicitly says OAuth is not currently implemented and needs no present changes. |
| C12 | Deferred session-management UI | AUTH-SEC-02 / Phase 3 | Deferred source item; current state and scope decision required | Staged source labels the UI deferred/placeholder; no implementation is authorized. |
| C13 | Remove old in-memory rate limiters after replacements | AUTH-SEC-01 / Phase 3 | Pending replacement/retirement evidence | Staged source; current limiter topology is graph-visible, but safe removal is not in scope. |
| C14 | Auth design-token CSS file | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; static design-system evidence pending. |
| C15 | Auth-specific theme toggle | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; component/use evidence pending. |
| C16 | Shared AuthShell wrapper | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; layout/component evidence pending. |
| C17 | Shared AuthForm wrapper | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; form-layout evidence pending. |
| C18 | InputField states and errors | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; component/state evidence pending. |
| C19 | PasswordStrength display | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; sign-up behavior evidence pending. |
| C20 | PasswordField reveal/strength behavior | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; graph locates `PasswordField`; behavior evidence pending. |
| C21 | PrimaryButton loading behavior | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; component/state evidence pending. |
| C22 | GhostButton onboarding/back behavior | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; component/state evidence pending. |
| C23 | Six-cell OTPInput behavior | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; graph locates `VerifyOtpForm` and OTP action paths. |
| C24 | CountdownLink resend cooldown | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; graph locates `resendOtpAction`; behavior evidence pending. |
| C25 | Login page rewrite | FLOW-01 / Phase 1 | Pending journey verification | Tracked login route and mapped login form, action, and hook. Runtime check pending. |
| C26 | Sign-up page rewrite | FLOW-01 / Phase 1 | Pending journey verification | Tracked sign-up route and mapped signup form, action, and hook. Runtime check pending. |
| C27 | Forgot-password page rewrite | FLOW-01 / Phase 1 | Pending journey verification | Tracked route and mapped `ForgotPasswordForm` and reset action. Runtime check pending. |
| C28 | Verify/OTP page rewrite | FLOW-01 / Phase 1 | Pending journey verification | Tracked route and mapped `VerifyOtpForm`, verify action, and resend action. Runtime check pending. |
| C29 | Update-password page rewrite | FLOW-01 / Phase 1 | Pending journey verification | Tracked route and mapped `UpdatePasswordForm` and update action. Runtime check pending. |
| C30 | Simplified auth layout using AuthShell | UX-01 / Phase 2 | Pending current-state reconciliation | Staged source; auth layout/static evidence pending. |
| C31 | Delete obsolete AuthCard | UX-01 / Phase 2 | Pending review of current use | `AuthCard` is tracked at `src/features/auth/components/AuthCard.tsx`. Check its current callers. |
| C32 | Onboarding component set | FLOW-01 / Phase 1 | Pending journey verification | Tracked onboarding route and mapped page, actions, and mutations. Runtime check pending. |
| C33 | Three-step onboarding controller | FLOW-01 / Phase 1 | Pending journey verification | Staged source and graphed onboarding path; state-transition evidence pending. |
| C34 | Login/sign-up hook updates | FLOW-01 / Phase 1 | Pending handoff verification | Graph locates `useLoginForm` and `useSignUpForm` with forms/actions; implementation result pending. |
| C35 | Final verification and cleanup | TRIAGE-01 / Phase 4 | Milestone-close criterion; pending earlier evidence | Staged source; complete only when the register is updated and all gaps have decisions. |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FLOW-01 | Phase 1 | Complete |
| UX-01 | Phase 2 | Pending |
| AUTH-SEC-01 | Phase 3 | Pending |
| AUTH-SEC-02 | Phase 3 | Pending |
| ACCESS-01 | Phase 4 | Pending |
| TRIAGE-01 | Phase 4 | Pending |

**Coverage:**

- v1 requirements: 6 total
- Mapped to phases: 6
- Unmapped: 0 ✓
- Imported constraints dispositioned at planning baseline: 35/35 (all awaiting phase evidence or an explicit future/deferred decision)

---
*Requirements defined: 2026-12-25*

*Last updated: 2026-12-25 after initial authentication verification roadmap*
