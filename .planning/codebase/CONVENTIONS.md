---
last_mapped_commit: c512800545c7e143957c7a3fc40b875ef12cd5a3
last_mapped_at: 2026-12-25
---
# Coding Conventions

**Analysis Date:** 2026-12-25

## Naming Patterns

**Files:**
- Use PascalCase for React components such as `src/features/clients/components/ClientsGrid.tsx`; use camelCase for utilities and server modules such as `src/lib/auth/getCachedUser.ts`.
- Co-locate a unit test beside its implementation with the `.test.ts` suffix, as in `src/lib/auth/getCachedUser.test.ts`.

**Functions:**
- Use descriptive camelCase, generally verb-noun for actions (`getCachedUser`) and `is`/`has` prefixes for predicates. React components and hooks use PascalCase and `use` prefixes respectively.

**Variables:**
- Use camelCase; boolean values use an `is`/`has`/`should` prefix. Constants use descriptive names and are often uppercase when representing a fixed domain collection (for example, `RESERVED_PATTERNS` in `src/features/organizations/server/router.ts`).

**Types:**
- Use PascalCase for interfaces, type aliases, and component prop types. Keep domain types near their feature, for example `src/features/projects/components/types.ts`.

## Code Style

**Formatting:**
- Prettier 3 is a development dependency, with `prettier-plugin-tailwindcss` installed for class ordering; no repository Prettier config file was detected. Preserve the prevailing double-quote imports and semicolon style shown in `src/lib/auth/getCachedUser.test.ts`.

**Linting:**
- Run `npm run lint` (`next lint`). `eslint.config.mjs` extends Next core-web-vitals and TypeScript rules, ignores build output, and enables `eslint-plugin-boundaries`.
- Respect the enforced feature direction in `eslint.config.mjs`: `src/app/**` may use features/lib/db/ui/trpc/config; `src/features/**` may use lib/db/ui/trpc/inngest/config; lower layers may not import routing or feature layers.

## Import Organization

**Order:**
1. External packages (`vitest`, React, Next, SDKs)
2. Workspace aliases (`@/lib/...`, `@/features/...`)
3. Relative modules in the same feature

**Path Aliases:**
- Use `@/*` mapped to `./src/*` in `tsconfig.json`; prefer it for cross-feature and shared imports.

## Error Handling

**Patterns:**
- Handle expected infrastructure failures at the boundary and provide a fallback where appropriate; `src/lib/auth/getCachedUser.test.ts` verifies Redis failure falls back to Supabase. Keep server validation and domain errors in server/action or router modules rather than leaking provider errors into UI components.

## Logging

**Framework:** console / application-specific logging; no dedicated logging framework was detected.

**Patterns:**
- Do not add noisy logs to reusable UI or data helpers. Log actionable server failures at integration boundaries and avoid secrets or credential values.

## Comments

**When to Comment:**
- Comment architectural constraints and non-obvious security or caching behavior, as seen in the boundary rationale in `eslint.config.mjs`; prefer self-explanatory names for ordinary code.

**JSDoc/TSDoc:**
- Not consistently detected; add documentation for exported APIs whose behavior or invariants are not evident from types.

## Function Design

**Size:** Keep functions focused on one responsibility; feature components can compose smaller helpers rather than mixing persistence, validation, and rendering.

**Parameters:** Prefer typed object parameters for multi-field operations and explicit domain types; avoid `any` except at unavoidable third-party boundaries.

**Return Values:** Return typed values or explicit result/error shapes. Async code should be awaited and tested for both success and provider-failure paths.

## Module Design

**Exports:** Use named exports for utilities, server functions, schemas, and shared types; default exports are appropriate where Next.js file conventions or a single React component require them.

**Barrel Files:** Not broadly detected. Import the concrete module unless an existing feature barrel establishes a stable public surface.

---

*Convention analysis: 2026-12-25*
