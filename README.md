<div align="center">

<img src="./public/logo.svg" alt="ClientSpace Logo" width="80" />

# ✦ ClientSpace

**The modern client management platform for freelancers & agencies.**  
Projects · Invoices · Contracts · Files · Real-time Collaboration — all in one workspace.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20DB-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com/)
[![tRPC](https://img.shields.io/badge/tRPC-v11-398CCB?style=flat-square)](https://trpc.io/)
[![Drizzle](https://img.shields.io/badge/Drizzle-ORM-C5F74F?style=flat-square)](https://orm.drizzle.team/)
[![License](https://img.shields.io/badge/License-MIT-purple?style=flat-square)](LICENSE)

</div>

---

## 📖 What is ClientSpace?

**ClientSpace** is a full-stack SaaS platform built for freelancers and small agencies who need a professional, centralized workspace to manage their clients, projects, invoices, and deliverables — without juggling ten different tools.

Clients get their own **white-labeled portal** to view project status, approve assets, sign contracts, and pay invoices. You get a powerful dashboard with AI-powered project health analysis, real-time collaboration, and deep analytics.

---

## ✨ Features

### 🏢 Organization & Multi-Tenancy

- Multi-org support with role-based access control (`owner`, `admin`, `member`)
- Custom **white-label domains** per organization (via Vercel Domains API)
- Organization-level branding (logo, colors, portal preview)
- Team invitations with secure token-based onboarding

### 👥 Client Management

- Full client lifecycle: lead → active → archived
- Client detail sheets with contact info, activity history, and notes
- Client-specific portals with isolated, secure access

### 📁 Project Management

- Create & manage projects with statuses, priorities, and milestones
- **Kanban milestone board** with drag-and-drop (dnd-kit)
- Real-time presence indicators so you know who's online
- AI-powered **Project Health Analysis** via Google Gemini — nightly risk scoring (budget, schedule, velocity)
- Project-level permissions and member management

### 📄 File Management & Approvals

- File upload with versioning and folder organization
- Per-file approval workflow (`pending → approved / needs_revision`)
- File type detection, previews, and download management
- Comments & threaded discussions on individual files

### 📑 Contracts

- Rich-text contract builder with PDF generation
- Secure **e-signature** flow for clients (token-authenticated signing page)
- Audit trail with cryptographic hash verification
- Automated email delivery via Resend

### 🧾 Invoices

- Invoice builder with line items, tax, and currency support
- **PDF generation** via `@react-pdf/renderer` + Inngest background jobs
- Stripe Connect integration for online payments
- Invoice status lifecycle: `draft → sent → paid → overdue`
- Financial summary charts with animated sparklines

### 🔔 Notifications

- Granular notification preference centre (per-event, per-channel)
- In-app notification feed + email delivery
- Real-time updates via Supabase Realtime subscriptions
- Activity log across all workspace entities

### 📊 Analytics & Reporting

- Dashboard with revenue metrics, project stats, and client overview
- Interactive charts (Recharts) with smooth count-up animations
- Exportable PDF reports for projects

### Phase 4 features

- Client portal messaging and an agency inbox for replies
- Invoice duplication into a new draft
- Project and milestone time tracking with one-click billing of unbilled hours into draft invoices
- Recurring invoice schedules and automated payment reminders
- Read-only public share links with expiry and optional password protection
- Project-completion CSAT surveys and client pulse analytics
- Contract templates with merge variables and a reusable clause library
- Project templates and a client onboarding checklist
- A portal Needs Attention hub and a client-facing milestone timeline
- AI-drafted weekly client status digests and change-order summaries for team review and publication
- Slack alerts and signed outbound webhooks for approvals, signatures, and payments

### 🔐 Security

- PostgreSQL enforces **Row Level Security (RLS)** using the user and organization context set by `withRLS`
- On successful logout, the app attempts to blocklist the JWT in Upstash Redis when both `jti` and `exp` are present. Blocklist checks fail open if the Redis lookup fails.
- Rate limiting for authentication, authenticated API requests, and public share and survey links
- Auth audit log

---

## 🏗️ Tech Stack

| Layer                       | Technology                           |
| --------------------------- | ------------------------------------ |
| **Framework**               | Next.js 16 (App Router, Turbopack)   |
| **Language**                | TypeScript 5                         |
| **Styling**                 | Tailwind CSS v4, shadcn/ui, Radix UI |
| **Animation**               | Framer Motion, GSAP, Motion          |
| **API**                     | tRPC v11 + TanStack Query v5         |
| **Database**                | PostgreSQL via Supabase              |
| **ORM**                     | Drizzle ORM                          |
| **Auth**                    | Supabase Auth (email and OTP)        |
| **Background Jobs**         | Inngest                              |
| **Caching / Rate Limiting** | Upstash Redis                        |
| **Email**                   | Resend + React Email                 |
| **Payments**                | Stripe Connect                       |
| **AI**                      | Google Gemini API                    |
| **File Storage**            | Supabase Storage                     |
| **PDF Generation**          | @react-pdf/renderer                  |
| **Testing**                 | Vitest, Playwright (Chromium)        |
| **Deployment**              | Vercel                               |

---

## 🚀 Getting Started

### Prerequisites

- [Bun](https://bun.sh/) `>= 1.0`
- [Node.js](https://nodejs.org/) `>= 20.9.0` for Next.js. Node 24 is the supported version for the full local and CI suite. Vitest uses Vite 8, which requires `^20.19.0 || >=22.12.0`.
- A [Supabase](https://supabase.com/) project with **Confirm Email = ON** in Auth. Client invite acceptance requires Supabase to set `email_confirmed_at` after the user confirms their address.
- An [Upstash Redis](https://upstash.com/) database
- A [Resend](https://resend.com/) account
- A [Stripe](https://stripe.com/) account (for payments)
- A [Google AI Studio](https://aistudio.google.com/) key (for Gemini AI health analysis)

### 1. Clone the Repository

```bash
git clone https://github.com/Mayank-Radadiya/ClientSpace.git
cd ClientSpace
```

### 2. Install Dependencies

```bash
bun install
```

### 3. Set Up Environment Variables

```bash
cp .env.example .env.local
```

Set the app URL, database connection, Supabase credentials, and the Upstash Redis credentials (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) in `.env.local`. Both Redis variables are required for login rate limiting. Configure additional integrations using the [environment template](.env.example).

- `WEBHOOK_ENCRYPTION_KEY` is a server-only base64 encoding of 32 random bytes. The app uses AES-256-GCM to encrypt outbound webhook signing secrets and newly saved Slack webhook URLs.
- `STRIPE_WEBHOOK_SECRET` signs events on the platform endpoint at `/api/webhooks/stripe`.
- `STRIPE_CONNECT_WEBHOOK_SECRET` is the separate signing secret for the Stripe Connect endpoint at `/api/webhooks/stripe/connect`.
- `STATUS_DIGEST_DELIVERY_SECRET` is a dedicated, stable secret for signing and verifying status digest email delivery history.
- `SHARE_TRUSTED_PROXY_IP_HEADER` is optional outside Vercel for share-link and CSAT rate limiting. Set it to an ingress header name only when the proxy overwrites it with a single client IP and direct access to the origin is blocked.

### 4. Set Up the Database

Run `bun run db:migrate` to apply the committed Drizzle journal through `0022_phase4_features.sql`. On a fresh database, apply the previously deployed base policies and supplemental migrations in their original order. Then apply the following SQL from `supabase/migrations/` in order. See the [database migration guide](drizzle/README.md) for the full sequence and cutover details.

1. `phase11-v2-rls-completeness.sql`
2. `phase12-lock-project-files-uploads.sql`
3. `phase13-p4-features-rls.sql` after Drizzle 0022 and before deploying the Phase 4 application workers
4. `phase14-security-polish-rls.sql` **after deploying the app version that uses explicit organization column lists for reads and inserts**

To load sample data into a development database, run `bun run db:seed`.

### 5. Start the Development Server

```bash
bun run dev
```

The app will be running at **[http://localhost:3000](http://localhost:3000)**.

---

## 📂 Project Structure

```
clientspace/
├── src/
│   ├── app/                    # Next.js App Router pages & layouts
│   │   ├── (auth)/             # Auth routes: login, signup, onboarding
│   │   ├── (dashboard)/        # Protected workspace: projects, clients, invoices
│   │   ├── (client)/           # Client portal: isolated, white-labeled views
│   │   ├── (marketing)/        # Public landing page
│   │   └── api/                # API routes (tRPC, Inngest, Stripe webhooks)
│   │
│   ├── features/               # Feature-based modules (self-contained)
│   │   ├── auth/               # Login, signup, OTP, password reset
│   │   ├── clients/            # Client CRUD, notes, portal access
│   │   ├── projects/           # Projects, milestones, members, health
│   │   ├── invoices/           # Invoice builder, PDF, Stripe payments
│   │   ├── contracts/          # Contract builder, e-signing, audit trail
│   │   ├── files/              # File uploads, versioning, approvals
│   │   ├── comments/           # Threaded comments on files & projects
│   │   ├── notifications/      # In-app & email notifications
│   │   ├── analytics/          # Dashboard metrics and charts
│   │   ├── billing/            # Stripe Connect & payment settings
│   │   ├── organizations/      # Org settings, members, custom domains
│   │   └── settings/           # Branding, preferences
│   │
│   ├── db/                     # Drizzle schema, migrations, client factory
│   ├── lib/                    # Auth helpers, tRPC client/server, Redis, utils
│   ├── emails/                 # React Email templates
│   ├── inngest/                # Background job functions (PDF gen, health analysis)
│   └── components/             # Shared UI components (shadcn/ui based)
│
├── drizzle/                    # SQL migration files
├── supabase/                   # Supabase config & edge functions
├── docs/                       # Architecture & implementation docs
└── scripts/                    # Utility scripts
```

---

## 🛠️ Scripts and testing

| Command                       | Description                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `bun run dev`                 | Start dev server with Turbopack                                                                                    |
| `bun run build`               | Create production build                                                                                            |
| `bun run start`               | Start production server                                                                                            |
| `bun run typecheck`           | Check TypeScript types                                                                                             |
| `bun run lint`                | Run ESLint                                                                                                         |
| `bun run test`                | Run Vitest test suite                                                                                              |
| `bun run test:watch`          | Run tests in watch mode                                                                                            |
| `bun run test:e2e`            | Run Playwright tests in Chromium against a production build                                                        |
| `bun run db:generate`         | Generate Drizzle migration files                                                                                   |
| `bun run db:migrate`          | Apply migrations to the database                                                                                   |
| `bun run db:push`             | Push schema directly (dev only)                                                                                    |
| `bun run db:studio`           | Open Drizzle Studio (DB GUI)                                                                                       |
| `bun run db:seed`             | Seed database with sample data                                                                                     |
| `bun reset.ts --confirm-wipe` | Wipe application data in a non-production database. `DATABASE_URL` must specify a single loopback PostgreSQL host. |

Install Chromium with `bunx playwright install chromium` and run `bun run build` before running Playwright locally.

CI runs on pushes to `v2.0.0` and pull requests targeting `v2.0.0` using Node 24, Bun, PostgreSQL 18 with `REQUIRE_ISOLATION_DB=1`, and Playwright Chromium. The workflow runs typechecking, the ESLint error baseline gate, Vitest, the production build, and Playwright. See the [CI workflow](.github/workflows/ci.yml).

---

## 🚢 Deployment

### Deploy on Vercel (Recommended)

1. Push your repository to GitHub
2. Import it on [vercel.com](https://vercel.com/new)
3. Add the app and enabled integration variables from `.env.example` in the Vercel dashboard
4. Deploy — Vercel will automatically detect the Next.js project

> **Custom Domain Support:** ClientSpace supports white-labeling via the Vercel Domains API. Each organization can connect their own domain which gets routed to their isolated client portal.

---

## 🤝 Contributing

Contributions are welcome! Please open an issue first to discuss what you'd like to change.

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m "feat: add your feature"`
4. Push to the branch: `git push origin feature/your-feature`
5. Open a Pull Request

---

## 📄 License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

---

<div align="center">

Built with ❤️ by [Mayank Radadiya](https://github.com/Mayank-Radadiya)

</div>
