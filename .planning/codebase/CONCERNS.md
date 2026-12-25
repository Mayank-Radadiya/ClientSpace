---
last_mapped_commit: c512800545c7e143957c7a3fc40b875ef12cd5a3
last_mapped_at: 2026-12-25
---
# Codebase Concerns

**Analysis Date:** 2026-12-25

## Tech Debt

**Mixed/duplicated graph identity:**
- Issue: Graphify contains repository-relative `src/...` nodes alongside absolute paths from a previous checkout.
- Files: `graphify-out/GRAPH_REPORT.md`, `src/`
- Impact: Architecture and dependency queries can point implementers at paths that do not exist in the current checkout.
- Fix approach: Regenerate the graph from a clean index and validate generated paths before using them in plans. An incremental update can retain old nodes.

**Large feature surfaces:**
- Issue: Client, project, invoice, file, portal, and dashboard components form dense communities with many cross-imports; Graphify identifies hubs such as `src/features/clients/client-detail/ClientDetailPage.tsx`, `src/features/projects/project-detail/ProjectDetailPage.tsx`, and `src/features/invoices/components/InvoiceBuilder.tsx`.
- Files: `src/features/clients/client-detail/ClientDetailPage.tsx`, `src/features/projects/project-detail/ProjectDetailPage.tsx`, `src/features/invoices/components/InvoiceBuilder.tsx`
- Impact: Changes to UI orchestration can have broad regression scope and are difficult to review as isolated domain changes.
- Fix approach: Keep domain orchestration thin, extract independently testable actions/query boundaries, and add focused regression tests around hub behavior.

## Known Bugs

**Error propagation is inconsistent:**
- Symptoms: Server actions return user-facing strings in some branches and expose `error.message` in catch blocks in others.
- Files: `src/features/files/server/actions.ts`, `src/features/auth/server/actions.ts`
- Trigger: Storage, database, or provider failures reaching action catch paths.
- Workaround: Not detected.

## Security Considerations

**Operational logging of identity data:**
- Risk: Authentication actions log audit metadata and provider/action errors; future additions could accidentally include more identifying or provider-sensitive data.
- Files: `src/features/auth/server/actions.ts`, `src/lib/authAudit.ts`, `src/features/files/server/actions.ts`
- Current mitigation: Login failure logging currently prefixes the email and file actions use generic response text for signed-upload failures.
- Recommendations: Define a redaction policy, use structured allow-listed metadata, and never pass raw provider errors to clients.

## Performance Bottlenecks

**Repeated server-side authorization and organization lookups:**
- Problem: Upload-token generation performs multiple sequential RLS queries for folder, project, membership, and organization before creating a signed URL.
- Files: `src/features/files/server/actions.ts`, `src/db/createDrizzleClient.ts`
- Cause: Authorization, plan enforcement, and storage preparation are coupled in one action path.
- Improvement path: Measure query latency first; consolidate safe lookups or add targeted indexes while preserving RLS boundaries.

## Fragile Areas

**File upload finalization:**
- Files: `src/features/files/server/actions.ts`, `src/features/files/server/mutations.ts`, `src/features/files/schemas.ts`
- Why fragile: Upload authorization, MIME/size limits, storage path construction, database finalization, and cache invalidation span several modules and external systems.
- Safe modification: Test each authorization role, rejected MIME/size case, storage failure, database failure, and successful revalidation path before changing the flow.
- Test coverage: No production-area test files were surfaced by Graphify for this path; coverage should be treated as a gap until verified.

**Authentication and account controls:**
- Files: `src/features/auth/server/actions.ts`, `src/lib/rateLimit.ts`, `src/lib/redis.ts`, `src/lib/authAudit.ts`
- Why fragile: Login depends on rate limiting, lockout state, Supabase session behavior, organization context, token revocation, and redirects.
- Safe modification: Preserve validation and rate-limit ordering; add tests for lockout transitions, provider failures, audit redaction, and organization/no-organization routing.
- Test coverage: No authentication test suite was surfaced by Graphify.

## Scaling Limits

**Cache and rate-limit availability:**
- Current capacity: Authentication and some invalidation behavior depend on Redis/Upstash-backed helpers.
- Limit: Provider latency, outages, or key growth can affect login, lockouts, and cache freshness.
- Scaling path: Document failure semantics, add timeouts/fallback behavior where safe, and monitor rate-limit/cache error rates.

## Dependencies at Risk

**Broad integration surface:**
- Risk: The application couples Next.js, Supabase, Drizzle, Redis/Upstash, Stripe, Resend, Inngest, tRPC, and client-side query/UI libraries.
- Impact: SDK upgrades or provider incidents can affect authentication, billing, files, email, and background work simultaneously.
- Migration plan: Maintain an integration ownership matrix, pin/test upgrades independently, and keep provider adapters behind `src/lib/` or feature server boundaries.

## Missing Critical Features

**Repository-wide operational observability:**
- Problem: No centralized error-tracking or metrics integration was identified in the Graphify map; logs are primarily local `console` calls in action paths.
- Blocks: Reliable diagnosis of provider failures, slow uploads, failed email/background jobs, and user-impacting regressions.

## Test Coverage Gaps

**Core server workflows:**
- What's not tested: Authentication actions, file upload authorization/finalization, billing/invoice flows, portal approvals, and organization/project access boundaries.
- Files: `src/features/auth/server/actions.ts`, `src/features/files/server/actions.ts`, `src/features/invoices/`, `src/features/portal/`, `src/features/organizations/server/`
- Risk: Authorization regressions and provider failure behavior can reach production unnoticed.
- Priority: High

**UI orchestration hubs:**
- What's not tested: Client/project detail pages, dashboard aggregation, invoice builder/list interactions, and file tabs.
- Files: `src/features/clients/client-detail/ClientDetailPage.tsx`, `src/features/projects/project-detail/ProjectDetailPage.tsx`, `src/features/invoices/components/InvoiceBuilder.tsx`, `src/features/files/components/FilesPageClient.tsx`
- Risk: Dense cross-feature components can regress through seemingly local changes.
- Priority: Medium

---

*Concerns audit: 2026-12-25*
