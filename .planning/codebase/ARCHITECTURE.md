---
last_mapped_commit: c512800545c7e143957c7a3fc40b875ef12cd5a3
last_mapped_at: 2026-12-25
---
<!-- refreshed: 2026-12-25 -->
# Architecture

**Analysis Date:** 2026-12-25

## System Overview

```text
Next.js App Router (`src/app`)
  ├─ marketing/public routes
  ├─ auth routes (`src/app/(auth)`)
  ├─ agency dashboard (`src/app/(dashboard)`)
  └─ client portal (`src/app/(client)`)
          │
          ▼
+ UI/features (`src/features/*`, `src/components/*`)
          │  server components, client hooks, tRPC calls
          ▼
+ tRPC application boundary (`src/lib/trpc/root.ts`, `src/features/*/server`)
          │
          ├─ session/auth (`src/lib/auth`, Supabase)
          ├─ Drizzle + transaction RLS (`src/db/createDrizzleClient.ts`)
          └─ integrations/jobs/email (`src/lib`, `src/inngest`, `src/emails`)
```

## Component Responsibilities

| Component | Responsibility | File |
|---|---|---|
| Root shell | Fonts, metadata, providers, global styles | `src/app/layout.tsx` |
| Route surfaces | URL-level rendering and loading/error boundaries | `src/app/(dashboard)`, `src/app/(client)`, `src/app/(auth)` |
| Feature UI | Domain screens, components, hooks, schemas | `src/features/projects`, `src/features/files`, `src/features/clients` |
| API boundary | Typed routers and procedures | `src/lib/trpc/root.ts`, `src/features/*/server/router.ts` |
| Persistence | PostgreSQL schema, relations, RLS-scoped Drizzle | `src/db/schema.ts`, `src/db/createDrizzleClient.ts` |

## Pattern Overview

**Overall:** Feature-oriented Next.js App Router with server/client route composition, tRPC domain routers, and PostgreSQL access through Drizzle.

**Key Characteristics:**
- Route groups separate agency dashboard, client portal, auth, marketing, and public signing flows.
- Each feature keeps UI, hooks, schemas, and server procedures together under `src/features/<domain>`.
- `appRouter` is the single typed API registry; database calls are tenant-scoped through `withRLS()`.

## Layers

**Routing and shells:** `src/app` owns URL mapping, layouts, loading, errors, and API route adapters. Dashboard pages compose `src/app/(dashboard)/_components/DashboardShell.tsx`; portal pages use `src/app/(client)/layout.tsx` and portal feature components.

**Feature presentation:** `src/features/*/components` contains domain screens and reusable widgets; `hooks` provide client query/mutation state; `schemas.ts` defines input validation.

**Server application:** `src/features/*/server/router.ts`, `queries.ts`, `mutations.ts`, and `actions.ts` implement domain operations. Register new tRPC routers in `src/lib/trpc/root.ts`.

**Persistence and identity:** `src/db/schema.ts` and `src/db/relations.ts` define models; `src/db/createDrizzleClient.ts` enforces transaction-local organization/user context; `src/lib/auth/session.ts` supplies session context.

## Data Flow

### Primary Dashboard Request Path

1. App Router page enters through `src/app/(dashboard)/dashboard/page.tsx`.
2. Page/shell composes `src/features/dashboard/components/DashboardPageClient.tsx`.
3. Client hooks call the typed router assembled in `src/lib/trpc/root.ts`.
4. Feature router/queries call `createDrizzleClient()` or `withRLS()` and return typed data.
5. Results render through feature components; mutations invalidate/refetch client query state.

### Client Portal Request Path

1. `src/app/(client)/portal/page.tsx` loads the portal surface.
2. Portal pages and clients such as `src/app/(client)/portal/projects/ProjectsPageClient.tsx` call portal procedures.
3. `src/features/portal/server/router.ts` validates client/project access and reads tenant-scoped data.
4. Portal components render documents, invoices, messages, approvals, and settings.

**State Management:** Server data is exposed through tRPC and client hooks; URL/filter state uses `nuqs`; local interaction state remains in React client components. Presence uses `src/features/projects/presence`.

## Key Abstractions

**Typed API router:** `appRouter` in `src/lib/trpc/root.ts`; add domain routers there and keep procedures in the owning feature's `server` directory.

**RLS database client:** `withRLS()` and `createDrizzleClient()` in `src/db/createDrizzleClient.ts`; use these for all request-time database access so organization/user settings remain transaction-local.

**Session context:** `src/lib/auth/session.ts`; use its user/org context at server boundaries rather than passing untrusted tenant identifiers from UI.

## Entry Points

- `src/app/(marketing)/page.tsx`: public product landing page.
- `src/app/(auth)/login/page.tsx`, `src/app/(auth)/sign-up/page.tsx`: authentication entry points.
- `src/app/(dashboard)/dashboard/page.tsx`: authenticated agency dashboard.
- `src/app/(client)/portal/page.tsx`: authenticated client portal.
- `src/app/api/trpc/[trpc]/route.ts`: HTTP tRPC adapter.
- `src/app/api/inngest/route.ts`: background function adapter.

## Architectural Constraints

- **Tenant isolation:** request-time DB operations must use `src/db/createDrizzleClient.ts` RLS wrappers.
- **Boundary typing:** expose server operations through tRPC routers registered in `src/lib/trpc/root.ts`.
- **Client/server split:** files using browser state or hooks must remain client components; route pages should compose them.
- **Global state:** providers are centralized in `src/provider/Provider.tsx` and `src/lib/trpc/provider.tsx`; avoid new mutable module singletons.
- **Circular imports:** no known intentional cycle; keep feature dependencies directed toward shared `src/lib`, `src/db`, and UI primitives.

## Anti-Patterns

### Bare database access

**What happens:** A feature bypasses `withRLS()` and queries the bare Drizzle instance.
**Why it's wrong:** Organization/user transaction context is absent, risking blocked or cross-tenant data access.
**Do this instead:** Use `createDrizzleClient()` or `withRLS()` from `src/db/createDrizzleClient.ts`.

### Cross-feature server leakage

**What happens:** Route components embed domain SQL or duplicate business rules.
**Why it's wrong:** Authorization and invalidation become inconsistent.
**Do this instead:** Put procedures in `src/features/<domain>/server` and consume them through tRPC/hooks.

## Error Handling

**Strategy:** Next.js route error/loading boundaries plus typed tRPC procedure errors and feature-level empty/error states.

**Patterns:** Use `src/app/(client)/portal/error.tsx` and route `loading.tsx` files for surface failures; validate inputs with feature schemas before mutations.

## Cross-Cutting Concerns

**Logging:** server actions, jobs, and integrations log at their owning server boundary.
**Validation:** feature `schemas.ts` files and server procedure validation.
**Authentication:** Supabase-backed session helpers under `src/lib/auth` with organization context enforced by RLS.

---

*Architecture analysis: 2026-12-25*
