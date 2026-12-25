## Upstash Redis-Based Auth Rate Limiting (Critical Fix #2 + #3 blocklist groundwork)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: nfr
- content: Upstash Redis-based authentication rate limiting and JWT blocklist groundwork.

## CSP Hardening + Security Headers (Medium Fix #6)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: CSP hardening and security headers using the Next.js response headers API.

## Contract Signing Security (Medium Fix #7)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: Contract-signing token storage and lookup protection, signer email verification, request rate limiting, and token expiry checks.

## Project Membership Check in File Upload (Medium Fix #8)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: Project membership verification for non-owner and non-admin file uploads.

## Fix Password Character Restriction (Medium Fix #9)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: nfr
- content: Password validation requiring uppercase, lowercase, number, and a special character without restricting the special-character set.

## Timing-Safe API Secret Comparison (Low Fix #10)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: Timing-safe internal API secret comparison.

## Implement resendInviteAction and revokeInviteAction (Low Fix #11)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: api-contract
- content: Resend and revoke invitation actions with authorization, pending-status checks, token replacement on resend, and revocation on revoke.

## Auth Audit Log — Database Migration + Helper (Info #13)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: schema
- content: Append-only authentication event log schema, migration, helper, and login/logout event logging.

## Account Lockout (Info #12)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: Login lockout flow with pre-login check, failed-login recording, automatic lockout, and clearing after successful login.

## MFA/TOTP for Admin/Owner Roles (Info #14)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: MFA/TOTP requirement checking and authentication-context enforcement for owner and admin roles.

## OAuth State Parameter Infrastructure (Info — for future use)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: protocol
- content: Future OAuth state nonce infrastructure; the document states that OAuth is not currently implemented and requires no present code changes.

## Session Management UI (Info #15)
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: nfr
- content: Deferred session-management security-settings section; the document states that current handling is a placeholder directing users to the Supabase dashboard.

## Remove old in-memory rate limiters
- source: docs/superpowers/plans/2026-06-16-auth-security-hardening.md
- type: nfr
- content: Remove old in-memory invite and token rate limiters after Redis-based replacements are used.

## Create design tokens CSS file
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Dedicated CSS custom properties for the authentication design system, including colors, typography, spacing, radius, and dark-mode overrides.

## Create ThemeToggle component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Auth-specific theme toggle component with light and dark mode behavior.

## Create AuthShell component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Auth layout wrapper with header, footer, back-link options, and theme toggle.

## Create AuthForm wrapper component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Centered authentication form-column wrapper with entrance animation.

## Create InputField component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Composable label, input, and error-message component supporting default, hover, focus, filled, error, and disabled states.

## Create PasswordStrength component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Four-segment password-strength bar with score labels.

## Create PasswordField component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Password input component with visibility toggle and signup strength indicator.

## Create PrimaryButton component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Full-width primary call-to-action component with loading-spinner state.

## Create GhostButton component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Outlined secondary button component for onboarding skip and back actions.

## Create OTPInput component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Six-cell OTP input with paste detection, auto-advance, and shake animation.

## Create CountdownLink component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Resend link with numeric cooldown countdown.

## Rewrite Login page
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Clean login form within the shared auth shell and form layout.

## Rewrite Sign Up page
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Clean sign-up form with password strength and password reveal.

## Rewrite Forgot Password page
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Clean forgot-password form with success transition.

## Rewrite Verify/OTP page
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Clean six-digit OTP verification page.

## Rewrite Reset Password (Update Password) page
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Clean reset-password page with success state.

## Rewrite AuthLayoutStructure (simplify)
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Simplify the auth layout structure to use the AuthShell wrapper.

## Delete obsolete AuthCard component
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Remove AuthCard because it is replaced by AuthShell and AuthForm.

## Create Onboarding components
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Workspace, invite, role-selection, role-card, and email-chip onboarding components.

## Create Onboarding Flow controller
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: protocol
- content: Three-step onboarding wizard controller.

## Update existing useLoginForm and useSignUpForm hooks
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: api-contract
- content: Update existing login and sign-up hooks for the redesigned forms.

## Final verification and cleanup
- source: docs/superpowers/plans/2026-06-17-auth-redesign.md
- type: nfr
- content: Final verification and cleanup for the authentication UI redesign.
