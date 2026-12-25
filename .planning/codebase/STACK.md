---
last_mapped_commit: c512800545c7e143957c7a3fc40b875ef12cd5a3
last_mapped_at: 2026-12-25
---
# Technology Stack

**Analysis Date:** 2026-12-25

## Languages

**Primary:**
- TypeScript 5 - application, server actions, route handlers, database schema, and background jobs in `src/`
- TSX - Next.js pages and React components in `src/app/`, `src/components/`, and `src/features/`

**Secondary:**
- SQL - Drizzle migrations and Supabase storage/setup SQL in `drizzle/` and `src/db/migrations/`

## Runtime

**Environment:**
- Node.js-compatible Next.js runtime; server code uses Node APIs and `postgres` in `src/db/pool.ts`
- Bun is used by the seed script in `package.json` (`db:seed`)

**Package Manager:**
- npm-compatible package metadata in `package.json`
- Lockfile: present (`bun.lock`)

## Frameworks

**Core:**
- Next.js 16.1.6 - App Router application, server components, route handlers, and middleware proxy (`src/app/`, `src/proxy.ts`)
- React 19.2.3 - UI and client components
- Tailwind CSS 4 - styling, configured through `postcss.config.mjs` and utility components
- tRPC 11 - typed client/server API layer in `src/lib/trpc/`

**Testing:**
- Vitest 4.1.7 - unit/component test runner (`package.json` scripts)
- `@vitest/ui` 4.1.7 - interactive test UI

**Build/Dev:**
- TypeScript 5 - compilation and type checking (`tsconfig.json`)
- Drizzle Kit 0.31.9 - PostgreSQL schema migrations and studio (`drizzle.config.ts`)
- ESLint 9 with `eslint-config-next` 16.1.6 - linting
- Prettier 3.8.1 with Tailwind plugin - formatting

## Key Dependencies

**Critical:**
- `@supabase/supabase-js` and `@supabase/ssr` - authentication, RLS-aware clients, admin operations, and object storage (`src/lib/supabase/`)
- `drizzle-orm` and `postgres` - typed PostgreSQL access (`src/db/`)
- `@trpc/server`, `@trpc/client`, and `@trpc/react-query` - typed RPC transport and React integration (`src/lib/trpc/`)
- `stripe` and Stripe React packages - billing and Stripe Connect/payment flows (`src/lib/stripe/`, `src/features/billing/`)
- `inngest` - durable background functions and event processing (`src/inngest/`)

**Infrastructure:**
- `@upstash/redis` and `@upstash/ratelimit` - domain caching and request rate limiting (`src/lib/redis.ts`, `src/proxy.ts`)
- `resend` and React Email packages - transactional email rendering and delivery (`src/emails/`, `src/lib/notifications/`)
- `@react-pdf/renderer`, `pdfjs-dist`, and `react-pdf` - invoice/contract PDF generation and viewing
- `zod` - schema validation across feature schemas
- `@tanstack/react-query` and `superjson` - tRPC query caching/serialization

## Configuration

**Environment:**
- Runtime variables are read directly from process environment in `src/lib/`, `src/db/`, `src/inngest/`, and route handlers; `.env`, `.env.local`, and `.env.example` exist (values not inspected).
- Database tooling loads `.env.local` in `drizzle.config.ts`.

**Build:**
- `next.config.ts` - security headers, CSP, and optimized package imports
- `tsconfig.json` - TypeScript compiler and path aliases
- `postcss.config.mjs` - Tailwind/PostCSS integration
- `drizzle.config.ts` - PostgreSQL schema and migration output
- `eslint.config.mjs` and Prettier configuration - static analysis and formatting

## Platform Requirements

**Development:**
- Node-compatible JavaScript runtime, Bun for `db:seed`, PostgreSQL connection, Supabase project, and configured third-party service variables.

**Production:**
- Next.js deployment target with server-side environment variables, PostgreSQL/Supabase connectivity, and reachable Inngest, Stripe, Resend, and Upstash services. Vercel-specific domain API support is implemented in `src/lib/vercel/domains.ts`.

---

*Stack analysis: 2026-12-25*
