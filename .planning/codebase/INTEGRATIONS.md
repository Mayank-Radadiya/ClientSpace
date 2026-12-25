---
last_mapped_commit: c512800545c7e143957c7a3fc40b875ef12cd5a3
last_mapped_at: 2026-12-25
---
# External Integrations

**Analysis Date:** 2026-12-25

## APIs & External Services

**Authentication, database, and storage:**
- Supabase - SSR authentication, RLS-aware database client, admin client, generated database types, and Storage buckets
  - SDK/Client: `@supabase/ssr`, `@supabase/supabase-js`
  - Auth: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - Entry points: `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `src/lib/supabase/middleware.ts`

**Payments:**
- Stripe - PaymentIntents, billing, and Stripe Connect organization accounts
  - SDK/Client: `stripe`, `@stripe/stripe-js`, `@stripe/react-stripe-js`
  - Auth: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
  - Entry point: `src/lib/stripe/server.ts`; asynchronous event handlers are in `src/inngest/functions/stripe/`

**Email:**
- Resend - transactional email and webhook processing
  - SDK/Client: `resend`, `@react-email/components`, `@react-email/render`
  - Auth: `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`; sender variables include `RESEND_FROM_EMAIL`, `DEFAULT_FROM_EMAIL`, `INVITE_FROM_EMAIL`, `ONBOARDING_FROM_EMAIL`, `CONTRACTS_FROM_EMAIL`, `NOTIFICATIONS_FROM_EMAIL`, and `SYSTEM_NOTIFICATION_EMAIL`
  - Entry points: `src/emails/send.ts`, `src/app/api/webhooks/resend/route.ts`

**Background jobs:**
- Inngest - notification, Stripe event, PDF, contract, and AI project-health jobs
  - SDK/Client: `inngest`
  - Auth: `INNGEST_EVENT_KEY`
  - Endpoint: `src/app/api/inngest/route.ts`

**AI:**
- Google Gemini API - project health analysis from Inngest jobs
  - Client: direct `fetch` calls in `src/inngest/functions/ai/projectHealthAnalysis.ts` and `src/inngest/functions/ai/singleProjectHealthAnalysis.ts`
  - Auth: `GEMINI_API_KEY`

**Custom domains:**
- Vercel Domains API - add/remove/verify organization custom domains
  - Client: direct `fetch` in `src/lib/vercel/domains.ts`
  - Auth: `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, optional `VERCEL_TEAM_ID`

## Data Storage

**Databases:**
- PostgreSQL, provisioned/connected through the Supabase project
  - Connection: `DATABASE_URL`
  - Client: `postgres` pool in `src/db/pool.ts`, Drizzle ORM in `src/db/index.ts` and `src/db/createDrizzleClient.ts`
  - Schema: `src/db/schema.ts` and `src/db/relations.ts`; migrations are in `drizzle/`

**File Storage:**
- Supabase Storage - invoice PDFs, signed contracts, and organization assets; see `src/inngest/functions/invoices/generatePdf.ts`, `src/inngest/functions/contracts/processSignedContract.ts`, and `src/db/seed/setup-invoice-storage.ts`.
- `next.config.ts` also allows S3 and Cloudflare R2 image/connect origins, but no direct SDK integration is detected in the scanned source.

**Caching:**
- Upstash Redis - domain resolution cache, analytics cache, and rate limiting
  - Client: `src/lib/redis.ts`, `src/proxy.ts`
  - Auth: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`

## Authentication & Identity

**Auth Provider:**
- Supabase Auth
  - Implementation: cookie-backed SSR clients in `src/lib/supabase/server.ts` and session refresh/admin flows in `src/proxy.ts` and `src/lib/supabase/admin.ts`; RLS applies to anon-key queries.

## Monitoring & Observability

**Error Tracking:**
- Not detected.

**Logs:**
- Server-side `console` logging is used in integrations such as `src/lib/stripe/server.ts`, `src/lib/vercel/domains.ts`, and Inngest functions.

## CI/CD & Deployment

**Hosting:**
- Next.js production deployment is supported; Vercel integration is explicit in `src/lib/vercel/domains.ts` and README deployment documentation.

**CI Pipeline:**
- Not detected in the repository configuration scanned.

## Environment Configuration

**Required env vars:**
- Core: `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `NODE_ENV`
- Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- Stripe: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- Email/jobs/cache: `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `INNGEST_EVENT_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- Optional feature integrations: `GEMINI_API_KEY`, `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`, `INTERNAL_API_SECRET`

**Secrets location:**
- Environment files are present (`.env`, `.env.local`, `.env.example`); values are intentionally not documented. Deployment secrets must be supplied through the hosting/runtime environment.

## Webhooks & Callbacks

**Incoming:**
- Inngest event endpoint: `src/app/api/inngest/route.ts`
- Resend webhook: `src/app/api/webhooks/resend/route.ts`
- Supabase auth callbacks: `src/app/api/auth/callback/route.ts` and `src/app/api/auth/sync-org/route.ts`
- Stripe events are consumed by Inngest Stripe handlers in `src/inngest/functions/stripe/`; a dedicated Stripe HTTP route was not detected in `src/app/api/`.

**Outgoing:**
- Resend email API from `src/emails/send.ts` and `src/inngest/functions/notification-dispatch.ts`
- Stripe API from billing/server modules using `src/lib/stripe/server.ts`
- Vercel Domains API from `src/lib/vercel/domains.ts`
- Gemini HTTP API from `src/inngest/functions/ai/`

---

*Integration audit: 2026-12-25*
