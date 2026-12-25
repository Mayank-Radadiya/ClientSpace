# Baseline: commit c512800, measured 2026-12-25

| Check | Result |
|---|---|
| TypeScript | 0 errors |
| Production build | Passes (with placeholder keys and the Google font stubbed) |
| Unit tests | 3 tests pass, in 1 file |
| `bun run lint` | Broken: `next lint` no longer exists |
| ESLint on `src` | 335 errors, 245 warnings (5 are rules-of-hooks bugs) |
| `bun.lock` | Out of date (`lenis` missing) until setup.sh refreshes it |

## Confirmed by reading the code
- No Stripe webhook route. Payment handlers exist but nothing sends them events.
- Portal Messages page uses mock data. Invoice Duplicate says "coming soon".
- Signatures, signed contracts and invoice PDFs use public storage URLs.
- Signature hash does not cover contract text, and its timestamp is not the stored one.
- `src/app/actions.ts` can insert a test user with no auth (not imported).
- README lists MFA, but it was removed in commit e928dbd.
- Production CSP allows `unsafe-eval`.
- 474 hardcoded hex colors in TSX. Two toast libraries.

Not tested: anything that needs real services (sign-in, database, email, payments, uploads).
