# ClientSpace Ideas (Out of Frozen v2.0.0 Phase 4 Scope)

Collected during Phase 1 audit. Do NOT implement these during v2.0.0 without explicit owner approval.

- Team-member invitation lifecycle (currently both invite paths issue client role tokens) and access management (`src/db/schema.ts:88,370`).
- CSAT response collection and reporting UI (`src/db/schema.ts:863`).
- Owner/admin MFA/TOTP enrollment and recovery (requires owner sign-in design approval; remove unsubstantiated claim from README in Phase 6).
- OAuth provider initiation and callback UI (requires owner sign-in design approval).
- Dedicated client contract library in portal, richer folder organization, and optional auto-approval deadline scheduler (`src/db/schema.ts:428`).
- Subscription plan administration UI (distinct from Stripe Connect Express login).
- Multi-currency exchange rate conversion with dated FX rates (Phase 3 separates totals by currency instead).
- Project-wide threaded discussions beyond asset comments.
- Verified marketing testimonials, help center, changelog, roadmap, status page, and legal docs (privacy/terms).
- Immutable external auth audit retention pipeline.
