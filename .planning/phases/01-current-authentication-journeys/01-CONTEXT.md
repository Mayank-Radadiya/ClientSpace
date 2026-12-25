# Phase 1 — Current Authentication Journeys

**Gathered:** 2026-12-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Verify the existing login, sign-up, verification, forgot-password, password update, and onboarding journeys for FLOW-01. Record the environment, method, user-visible states, and route-to-implementation handoffs for each journey. Application changes and remediation belong to later work.

</domain>

<decisions>
## Implementation Decisions

### Test environment and test accounts

- **D-01:** Use an existing isolated non-production environment for browser checks. Confirm the environment is available and isolated before running a browser check that creates or changes data.
- **D-02:** Use a fresh signup account and a separate designated returning-user account. Use the signup account for the new-user path and keep returning-user checks independent of signup success.
- **D-03:** Obtain verification codes and password reset emails from the environment’s email capture tool when it is available. Record whether the expected message and subsequent app behavior were observed. Keep codes and reset links out of the evidence record.
- **D-04:** Continue static review and any browser checks whose prerequisites are available. Mark each affected check as blocked when its environment, account, or email capture prerequisite is missing. Name the missing prerequisite and distinguish source inspection from executed results.

</decisions>

<canonical_refs>
## Canonical References

Downstream agents should read these before planning the phase.

### Scope and acceptance

- `.planning/PROJECT.md` defines the authentication verification milestone and its scope.
- `.planning/ROADMAP.md` defines the Phase 1 goal and success criteria.
- `.planning/REQUIREMENTS.md` defines FLOW-01 and maps constraints C25–C29 and C32–C34 to Phase 1.
- `.planning/intel/constraints.md` records the imported constraints and their provenance.
- `docs/superpowers/plans/2026-06-17-auth-redesign.md` records the historical auth and onboarding targets. Use the current checkout and observed behavior as evidence of current state.

### Codebase navigation and checks

- `.planning/codebase/STRUCTURE.md` maps App Router entries and feature modules.
- `.planning/codebase/TESTING.md` describes the existing Vitest checks and their scope.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- The login and signup hooks are `src/features/auth/components/Login/useLoginForm.ts` and `src/features/auth/components/SignUp/useSignUpForm.ts`. Trace them to the forms and auth actions for FLOW-01.
- `src/lib/auth/getCachedUser.test.ts` provides a mocked Vitest example. Browser evidence is gathered through the approved test environment.

### Established Patterns

- Auth route pages live under `src/app/(auth)/`. Their implementation is organized under `src/features/auth/` and `src/features/onboarding/`.
- Separate evidence from source inspection, existing automated checks, and executed browser checks so reviewers can see what each result establishes.

### Integration Points

- Start with `src/app/(auth)/login/page.tsx`, `src/app/(auth)/sign-up/page.tsx`, `src/app/(auth)/verify/page.tsx`, `src/app/(auth)/forgot-password/page.tsx`, `src/app/(auth)/update-password/page.tsx`, and `src/app/(auth)/onboarding/page.tsx`.
- Follow the relevant handoffs through `src/features/auth/server/actions.ts`, `src/app/api/auth/callback/route.ts`, and `src/features/onboarding/server/actions.ts`.

</code_context>

<specifics>
## Specifics

The environment address, account access, and email capture availability are still to be confirmed. Treat them as prerequisites for the affected runtime checks under D-04.

</specifics>

<deferred>
## Deferred Ideas

None raised during this discussion.

</deferred>
