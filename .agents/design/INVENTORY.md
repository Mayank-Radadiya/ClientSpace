# ClientSpace before the design refresh

Baseline source: `10f0eddeab655a1cbec550de537b4ba5fd0eedfb` on `Mayank-Radadiya/design-phase-0`. This inventory describes the product at that commit and the local fixture used to expose its screens.

## Local demo

Install with `scripts/agent/heavy.sh bun install --frozen-lockfile` if the worktree has no dependencies. The demo needs local PostgreSQL 18, Node, Bun and Playwright Chromium. Set `CLIENTSPACE_TEST_PG_BIN` to the PostgreSQL 18 binaries if automatic detection fails. Install the browser with `scripts/agent/heavy.sh bunx playwright install chromium` if needed.

```sh
scripts/agent/heavy.sh node scripts/agent/design-baseline.mjs
```

This runs the loopback portal fixture with a fresh temporary PostgreSQL cluster and the fake auth and Redis services on port 3171. Chromium opens the app on port 3170. The runner writes `.design-shots/before/index.html`, individual galleries, and JSON reports. The reports include the requested URL, terminal browser URL, HTTP redirects and status, heading, console and page exceptions, and document-level horizontal overflow. The runner stops Next and PostgreSQL on exit.

The capture browser uses a loopback HTTP origin and blocks external requests. Its proxy checks each HTTP redirect before the browser follows it. Expected error pages, including outage responses, still count if their screenshots are written. A required image or PDF that is missing makes the run exit non-zero and leaves the reports available.

Use the following command after an initial run to capture the supplementary views, retry routes with missing images, and fetch the two private PDFs again. It starts a new fixture with fresh token URLs. It retains the first run’s report and adds results for the supplementary and retry groups.

```sh
scripts/agent/heavy.sh node scripts/agent/design-baseline.mjs --supplement
```

For interactive exploration, run the fixture and prepare the browser states from a second terminal.

```sh
scripts/agent/heavy.sh bun --no-env-file e2e/fixtures/portal-shell.ts 3170 3171 --design-demo
node scripts/agent/design-baseline.mjs --prepare
```

Use the states with the Playwright CLI. The first command below opens the populated owner dashboard. The second opens the portal for Sam Chen.

```sh
bunx playwright open --load-storage=.design-shots/owner.json http://127.0.0.1:3170/dashboard
bunx playwright open --load-storage=.design-shots/client.json http://127.0.0.1:3170/portal
```

| Browser state         | Local identity                          | Organization and entry point                                                        |
| --------------------- | --------------------------------------- | ----------------------------------------------------------------------------------- |
| `owner.json`          | Alex Rivera, `user-101@example.invalid` | Northwind Studio at `/dashboard`                                                    |
| `empty.json`          | Alex Rivera, same account               | Fieldwork Studio at `/dashboard`. Switch between it and Northwind at `/switch-org`. |
| `client.json`         | Sam Chen, `user-104@example.invalid`    | Juniper Goods in Northwind Studio at `/portal`                                      |
| `onboarding.json`     | Morgan Reed, `user-502@example.invalid` | Signed-in user without a membership at `/onboarding`                                |
| Fresh browser context | Unauthenticated                         | Marketing, auth forms and public token pages                                        |

The fixture installs sessions using the same test cookies as the portal e2e tests. It exposes the seeded route IDs and one-run public URLs in `.design-shots/demo-routes.json`. Each session lasts one hour. For a clean reset, stop the foreground fixture with Ctrl-C, restart it, and rerun `--prepare`. Shutdown deletes only its temporary database. Keep `.design-shots/` local and ignored. The demo uses fixture data, mock identities and local service placeholders. The storage stub is enabled only for the design fixture and serves the seeded PDFs through the app’s normal authorization path.

Northwind includes clients across all five relationship stages and active/revoked login states, four contact categories, six project statuses and four priorities, three milestone and file approval statuses, four invoice statuses, six contract statuses, active and paused schedules, billed/unbilled/nonbillable time, draft and sent digests, a client/team message thread, read and unread notifications, activity, a survey response, timeline and pulse data, templates, clauses, and a portal checklist. Fieldwork has owner membership and no customer work records.

## Route inventory

Route parameters below are pattern names. The gallery uses the equivalent fixture URLs. **Empty** indicates a capture in the owner’s empty workspace. **Loading** identifies source-rendered skeletons or pending states. The stable screenshot sweep captures each page after navigation, with transient states listed separately. See [Capture results](#capture-results) for observed status, errors and layout issues.

### Marketing and authentication

| Route                    | Audience                   | Sections and components                                                                                                                                 | States                                                                        |
| ------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `/`                      | Public                     | `Navbar`, `Hero`, `LogoMarquee`, `FeatureTabs`, `StatsSection`, `HowItWorks`, `Comparison`, `Testimonials`, `Pricing`, `FaqSection`, `FinalCta`, footer | Landing, feature tabs, pricing cadence, FAQ disclosure                        |
| `/login`                 | Public                     | `LoginForm`, email/password, recovery link, return destination                                                                                          | Initial, invalid credentials, validation, lockout, quota outage on submission |
| `/sign-up`               | Public                     | `SignupForm`, account fields, submit and login link                                                                                                     | Initial, validation, pending, auth failure                                    |
| `/verify`                | Public                     | `VerifyOtpForm`, email verification, code and resend                                                                                                    | Initial, missing email, invalid/expired code, resend                          |
| `/forgot-password`       | Public                     | `ForgotPasswordForm`, email and reset request                                                                                                           | Initial, pending, confirmation, errors                                        |
| `/update-password`       | Signed-in recovery session | `UpdatePasswordForm`, password and confirmation                                                                                                         | Form, validation, redirects to login without session                          |
| `/onboarding`            | Signed-in, no org          | `CreateOrganizationForm`, organization details                                                                                                          | Setup, pending, validation, redirect with membership or no session            |
| `/onboarding/add-client` | Signed-in with org         | `AddClientForm`, first client and invitation                                                                                                            | Initial, validation, skip, auth redirects                                     |

### Owner workspace

The dashboard layout wraps pages in `DashboardShell`, shared navigation, workspace and user menus, global realtime/provider wiring and a notifications bell. Several pages use `PageLayout`. Buttons, cards, dialogs, menus, inputs, skeletons and status badges come from shared UI and feature components. Invoice, file and contract detail views share `LifecycleRail`.

| Route                                   | Sections and components                                                                               | States                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `/dashboard`                            | `DashboardPageClient`, summary metrics, attention, project and revenue sections                       | Populated, Empty, skeleton, query error/503                                |
| `/clients`                              | `ClientsPageClient`, search and filters, client rows, add/invite actions                              | Populated, Empty, filtered empty, lifecycle and invite states              |
| `/clients/[id]`                         | `ClientDetailPage`, company and contact details, lifecycle and access, related work, notes            | Populated, missing client, pending actions                                 |
| `/contacts`                             | `ContactsPageClient`, contact book, categories and edit actions                                       | Populated, Empty, search empty, validation                                 |
| `/projects`                             | `ProjectList`, filters, project cards and create action                                               | Populated, Empty, loading, filtered empty                                  |
| `/projects/templates`                   | `ProjectTemplates`, template list and editor for milestones, folders and checklist                    | Populated, Empty, loading, validation                                      |
| `/projects/[projectId]`                 | `ProjectDetailPage`, status, project tabs, milestone and notes sections, `ShareLinksDialog`           | Populated, missing project, scoped error boundary                          |
| `/projects/[projectId]/files`           | Breadcrumb, `FilesPageClient`, folder/sidebar and file content, upload and share                      | Files present, empty folder, skeletons, errors                             |
| `/projects/[projectId]/files/[assetId]` | `AssetDetailView`, preview, versions, comments, approval and `ShareLinksDialog`                       | Populated metadata, unavailable preview, missing asset, status rail        |
| `/projects/[projectId]/invoices`        | Breadcrumb, `ProjectInvoicesPageClient`, project-scoped invoices and totals                           | Populated, empty, missing project                                          |
| `/invoices`                             | `InvoicesPageClient`, summaries, filters, invoice rows and create link                                | Populated, Empty, status filters                                           |
| `/invoices/create`                      | `InvoiceCreateClient`, builder, client/project, dates, currency, line items and totals                | Initial, prefilled, empty client picker, validation and pending submission |
| `/invoices/[invoiceId]`                 | `InvoiceDetailPageClient`, lifecycle, summary, lines, totals, document and invoice actions            | Draft/sent/overdue/paid, PDF pending/ready/failed, missing invoice         |
| `/invoices/[invoiceId]/edit`            | `InvoiceEditClient`, builder populated with invoice data                                              | Editable draft, read-only restrictions, missing invoice, validation        |
| `/invoices/recurring`                   | `RecurringInvoicesPage`, schedule list and composer, cadence, line items and history                  | Active, paused, Empty, loading, validation                                 |
| `/time`                                 | `TimeWorkspace`, time rows, filters and entry editor                                                  | Billed, unbilled, nonbillable, Empty, validation                           |
| `/contracts`                            | `ContractsPageClient`, list, status filters and new-contract action                                   | Draft/sent/viewed/signed/declined/expired, Empty                           |
| `/contracts/[contractId]`               | `ContractDetailClient`, editor or rendered contract, lifecycle, signer/audit, PDF and signing actions | Draft editor, signed detail, status-specific actions, missing contract     |
| `/contracts/templates`                  | `ContractTemplatesClient`, templates, editor, variables and clause library                            | Populated, Empty, edit and validation                                      |
| `/messages`                             | `MessagesInbox`, thread list, conversation and composer                                               | Populated inbox, Empty, loading, selected/no thread, send error            |
| `/notifications`                        | `NotificationHistoryList`, read/unread history, filtering and mark-read                               | Populated, Empty, loading, read/unread                                     |
| `/dashboard/notifications`              | Alias to `/notifications`                                                                             | Redirect                                                                   |
| `/activity`                             | `ActivityPageClient`, event stream and filters                                                        | Populated, Empty, filtered empty                                           |
| `/digests`                              | `AgencyDigests`, period and project, preview/editor and send flow                                     | Draft/sent, Empty, validation                                              |
| `/analytics`                            | `AnalyticsPageClient`, period controls, revenue, project and client charts                            | Populated, Empty, date range changes                                       |
| `/analytics/pulse`                      | `CsatPulseCard`, client feedback and project survey actions                                           | Feedback, Empty, pending and errors                                        |
| `/reports`                              | `ReportsPageClient`, financial summaries, date/client/currency filters, CSV/print                     | Populated, Empty, export pending/error, route error boundary               |
| `/switch-org`                           | `OrgSwitcherGrid`, workspace choices                                                                  | Two owner workspaces, active selection, pending switch                     |
| `/switch-org/open`                      | Server-rendered handoff confirmation and form for team inbox/client portal                            | Valid confirmation, invalid 400, login/authorization failures              |
| `/settings`                             | Redirect to `/settings/profile`                                                                       | Redirect                                                                   |
| `/settings/profile`                     | `ProfileSettingsClient`, profile and timezone controls                                                | Saved, pending, validation                                                 |
| `/settings/appearance`                  | Theme selection                                                                                       | System/light/dark and selected mode                                        |
| `/settings/business`                    | `BusinessSettingsClient`, business identity and invoice address/tax data                              | Existing data, optional fields empty, validation                           |
| `/settings/branding`                    | `BrandingSettings`, portal brand, logo and colors                                                     | Defaults, configured name, optional assets, pending/error                  |
| `/settings/domain`                      | `CustomDomainSettings`, domain and verification requirements                                          | Unconfigured, pending/verifying/active/error in code                       |
| `/settings/notifications`               | `NotificationPreferenceCentre`, event/channel matrix                                                  | Defaults, loading, save/error                                              |
| `/settings/webhooks`                    | `WebhookSettings`, subscriptions, events and deliveries                                               | Empty, configured/delivery views in code, errors                           |
| `/settings/billing`                     | `BillingStatusCard`, `ConnectStripeCard`, connect and payout setup                                    | Disconnected, loading, connected/restricted states in code                 |
| `/settings/billing/connect/callback`    | `ConnectReturn`, refresh status and return                                                            | Loading, success/incomplete/error, role guard                              |
| `/settings/billing/connect/refresh`     | `ConnectReturn`, resume expired onboarding                                                            | Loading, retry/redirect or error, role guard                               |

### Client portal

`(client)/layout.tsx` supplies branded shell and `ClientSidebar` on the first-party portal. Custom-domain requests can rewrite their URL into the portal. The fixture uses the normal first-party portal and seeded role cookies.

| Route                         | Sections and components                                                                 | States                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `/portal`                     | `PortalDashboardClient`, `PortalAttention`, project cards, invoices, and `ActivityFeed` | Populated, empty sections, Suspense skeleton, quota outage       |
| `/portal/projects`            | `ProjectsPageClient`, scoped projects and cards                                         | Populated, empty, loading                                        |
| `/portal/projects/[id]`       | Project brief, badges, milestones, presence and links                                   | Populated, missing/forbidden project, timeline states            |
| `/portal/projects/[id]/files` | `PortalAssetList`, review assets and `ClientFileUploader`                               | Populated, no files, upload/preview outcomes                     |
| `/portal/documents`           | `DocumentsPageClient`, client documents and download links                              | Populated, loading, empty, unavailable download                  |
| `/portal/invoices`            | `ClientInvoiceList`, invoice records                                                    | Sent/overdue/paid, empty, draft excluded                         |
| `/portal/invoices/[id]`       | `LifecycleRail`, `PaymentPanel` or `InvoicePaidState`, details and PDF                  | Due/paid, pending skeleton, payment unavailable, missing invoice |
| `/portal/messages`            | `MessagesInbox`, thread list and conversation                                           | Populated, empty, loading, sending/error                         |
| `/portal/onboarding`          | `OnboardingChecklist`, progress and actions                                             | Pending/completed/skipped, empty and missing-workspace notices   |
| `/portal/timeline`            | `MilestoneTimeline`, project events, `RetryButton`                                      | Populated, loading, empty or retry                               |
| `/portal/digests`             | `ClientDigests`, sent project updates                                                   | Sent, empty, loading/error in client component                   |
| `/portal/settings`            | `SettingsPageClient`, account settings                                                  | Populated/defaults, loading, save/error                          |

### Public links and system states

| Route or boundary       | Sections and components                                                                                                                                  | States                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `/client/auth`          | `ClientAuthForm`, organization invitation, sign in or accept                                                                                             | Valid invitation, missing/invalid/expired invitation, submit error                            |
| `/invite/accept`        | `AcceptInviteForm`, identity and password                                                                                                                | Valid, missing/invalid, loading, error                                                        |
| `/share/[token]`        | `PublicShareView`, scoped project or asset content, password form, download controls                                                                     | Valid, password required, expired/revoked or invalid, unavailable, loading and error boundary |
| `/sign/[token]`         | `SigningPageClient`, sanitized contract, consent, signature and submit                                                                                   | Ready, signed, declined, expired, invalid, temporarily unavailable                            |
| `/sign/[token]/success` | Signed confirmation with check icon and link, generic pending/invalid/unavailable notices                                                                | Signed, pending, invalid, outage                                                              |
| `/csat/[token]`         | `SurveyForm`, rating and comment, or `SurveyNotice`                                                                                                      | Ready, submitted, expired, invalid, rate-limited, unavailable                                 |
| `/domain-not-found`     | Portal unavailable icon, instructions and return link                                                                                                    | Direct route and unknown/unverified-domain rewrite                                            |
| Unknown page            | Root `not-found.tsx`, heading and recovery link                                                                                                          | Browser 404 or streamed not-found body                                                        |
| Portal not found        | `(client)/portal/not-found.tsx`                                                                                                                          | Missing scoped portal record                                                                  |
| Proxy quota outage      | Protected page request can return plain-text 503                                                                                                         | Redis unavailable                                                                             |
| Root and global errors  | `app/error.tsx`, `global-error.tsx`                                                                                                                      | Boundary recovery UI after render failure                                                     |
| Feature errors          | Portal, project detail, project files, reports and public share `error.tsx` boundaries                                                                   | Scoped error with retry/back action                                                           |
| Route loading           | Root, auth, dashboard, projects/list, project files, messages, portal root/projects/documents/messages/settings/timeline, invite and share `loading.tsx` | Transient skeleton/spinner, plus inline Suspense in billing, portal home and invoice detail   |

### Handlers, email and documents

| Route or artifact                                                | Purpose and states                                                                                                                                                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/auth/callback`                                         | Auth code exchange, redirect to target or login error                                                                                                                                               |
| `GET /api/auth/sync-org`                                         | Resolve active workspace, then dashboard, onboarding or login                                                                                                                                       |
| `GET /api/health`                                                | JSON Redis health or unavailable                                                                                                                                                                    |
| `GET/POST/PUT /api/inngest`                                      | Job handler endpoint                                                                                                                                                                                |
| `GET/POST /api/trpc/[trpc]`                                      | Procedure transport, authorization/validation/quota errors                                                                                                                                          |
| `GET /api/share/[token]/download`                                | Scoped file download capability, unavailable for invalid or unauthorized links                                                                                                                      |
| `POST /api/share/[token]/password`                               | Password check and scoped unlock cookie, invalid/unavailable responses                                                                                                                              |
| `POST /api/webhooks/resend`                                      | Signed email events and bounce processing                                                                                                                                                           |
| `POST /api/webhooks/stripe`, `POST /api/webhooks/stripe/connect` | Signature-checked Stripe events                                                                                                                                                                     |
| `GET /api/invoices/[invoiceId]/pdf`                              | Private invoice PDF redirect with role and invoice-state checks, including not-ready, unavailable or unauthorized responses                                                                         |
| `GET /api/contracts/[contractId]/pdf`                            | Private signed contract PDF redirect with role checks, including pending, unavailable or unauthorized responses                                                                                     |
| `GET/HEAD/POST /switch-org/open`                                 | Confirmation screen, headers, and origin-checked handoff                                                                                                                                            |
| `/favicon.ico`                                                   | Static browser icon                                                                                                                                                                                 |
| Emails in `src/emails`                                           | Client invite, first client added, asset status, new comment, contract signing request, signed client copy and signed agency notification. `AssetStatusEmail.preview.tsx` is a development preview. |
| PDFs                                                             | Invoice document in the Inngest PDF job, signed-contract document in its signing job, and project report PDF via the reports export action. Separate artifacts, not HTML pages.                     |

## Verified plans and public claims

| Tier in `src/config/plans.ts` | Configured per-upload limit |
| ----------------------------- | --------------------------: |
| `starter`                     |                      50 MiB |
| `pro`                         |                     250 MiB |
| `growth`                      |                     500 MiB |
| `business`                    |                       1 GiB |

The plan source defines upload limits. Project creation reads a separate `plan_limits` database row and counts workspace projects. Custom-domain setup is blocked for Starter in the owner UI and server router. Starter also has a five-invoice-per-month check in the standard invoice creation action. The landing section separately hardcodes Starter, Studio and Agency, with monthly figures of $29, $79 and $199 and annual figures of $290, $790 and $1,990. The pricing toggle changes display copy. The app has Stripe Connect onboarding and client invoice payments, including recurring invoice schedules that create client invoices. There is no product subscription checkout, customer subscription management or free-trial lifecycle in the audited code. The trial buttons lead to registration. The schema’s `stripeCustomerId` field has no subscription implementation attached. Team roles exist. No SSO flow or SLA enforcement was found. The repo establishes no commercial SLA, billed pricing or support commitment.

The issues in `CURRENT_PROBLEMS.md` are still present in the baseline source. The hero uses the $1.8M watermark, the navbar says “41 studios online,” and the marquee, testimonials and stats have hardcoded proof. Section metadata still renders the serial, sheet, location and timestamp strips. The workflow section retains incident-log styling. The pricing and FAQ also claim project caps, downgrade behavior, custom-domain eligibility and discounts independently of `PLAN_LIMITS`. Phase 1 needs owner-verified claims and offer terms for these sections.

Literal colors surfaced in `src/app/_components/SidebarLink.tsx`, `src/app/layout.tsx`, the public signing client and `src/components/landing/Hero.tsx`. The scan records source literals. CSS token definitions were excluded from that observation.

## Capture results

The gallery is at `.design-shots/before/index.html` in this worktree. The historical Phase 0 evidence below records 840 attempts across 140 route, account and state combinations, with 810 PNGs and two downloadable PDFs. The initial owner sweep missed 30 variants during cold compile or streamed navigation. The owner supplement recovered all 30. All 66 `src/app` page routes have six viewport and theme variants across the historical galleries. A fresh replay generates new fixture URLs, includes routes added to the primary sweep since the historical run, and creates retry groups according to its own failures. Its attempt and image counts can differ.

The invoice and contract PDF handlers each returned HTTP 302 to the loopback store. Each redirect returned HTTP 200 with a PDF. The owner also switched from Northwind to Fieldwork through the normal workspace picker and received the Fieldwork session selection.

| Gallery        | Scenarios | PNGs | Final HTTP  | Console errors | Page exceptions | Overflow | Capture failures |
| -------------- | --------: | ---: | ----------- | -------------: | --------------: | -------: | ---------------: |
| public         |        26 |  156 | 200, 404    |              7 |               0 |        0 |                0 |
| owner          |        42 |  222 | 200, 400, — |            230 |               2 |        0 |               30 |
| client         |        13 |   78 | 200         |             78 |               0 |        2 |                0 |
| empty          |        21 |  126 | 200         |            118 |               2 |        0 |                0 |
| onboarding     |         2 |   12 | 200         |              0 |               0 |        0 |                0 |
| outage         |         5 |   30 | 200, 503    |              6 |               0 |        0 |                0 |
| outage-owner   |         1 |    6 | 503         |              6 |               0 |        0 |                0 |
| public-extra   |         5 |   30 | 200         |              0 |               0 |        0 |                0 |
| owner-extra    |        16 |   96 | 200         |             90 |               0 |        0 |                0 |
| client-extra   |         7 |   42 | 200         |             36 |               6 |        0 |                0 |
| empty-extra    |         1 |    6 | 200         |              6 |               0 |        0 |                0 |
| domain-rewrite |         1 |    6 | 200         |              0 |               0 |        0 |                0 |

Counts in the last four columns refer to viewport/theme attempts, including expected HTTP errors and fixture errors. Use `report.json` or `route-coverage.md` within the gallery for per-attempt evidence. Next can stream an error or redirect after the HTTP response has started. The report preserves the requested route, final browser location, navigation HTTP redirects and visible heading.

### Findings for the brief and rollout

- The mobile owner header still displays a FlowX wordmark. The dashboard mixes blue/violet shell effects, large KPI cards and a compact icon rail on desktop. Its loading skeleton was visible during the first capture and is useful for comparison with the settled state.
- The seeded invoice list renders draft, sent, paid and overdue rows together. Create and edit use a legacy Next link wrapper. Capture logs surface its development deprecation.
- The populated notification history raised a hydration exception when relative timestamps crossed a minute boundary between server render and client hydration. The browser replaced the server-rendered subtree.
- The project detail animation emitted an opacity/transform hydration mismatch in all six reduced-motion captures. One 768 px light homepage capture also logged mismatched FAQ accordion attributes.
- The portal invoice list overflowed the document at 390 px in both themes. No other document-level horizontal overflow was recorded.
- Juniper Spring Collection’s portal files screen rendered a not-found view with HTTP 200. The same client can read the project, but `portal.projectAssets` returned HTTP 500 with “Cannot read properties of null (reading 'email')” while mapping an annotation author. Packaging Proofs renders the files list through client-side recovery. All six of its captures reported a server-rendering failure from PDF.js because Node lacks `DOMMatrix` in this runtime.
- Portal Recent Activity stayed empty even with project events. The local database has the release policy that restricts raw activity rows to team roles.
- The first signing sweep saw one “Link changed” state when two browsers reached an unsnapshotted viewed contract together. The demo now seeds the canonical snapshot, which is how the normal signing flow freezes the document.
- Some early signed-in images include the Next development issue badge, and their browser log contains loopback Supabase auth CORS and Realtime handshake errors. The demo now permits its app origin for the auth user response. Live Realtime, live integration setup, outbound email delivery and payment completion are outside the local capture.

### Remaining capture limits

- Stripe Connect return pages were reached with a disconnected account. The connected-state layout, live custom-domain provisioning, outbound delivery and payment completion need provider-backed testing. The unknown-domain rewrite was captured locally.
- The proxy’s unstyled 503 was captured for the login request and protected dashboard. Signing had explicit unavailable screens. Share and survey showed quota copy during the same outage.
- Root, global and scoped render boundaries are transient states without direct URLs. Browser captures show the soft not-found shells and the portal files fallback above. Dedicated previews for every skeleton and error boundary, email rendering, and the project report PDF were outside this stable route sweep.
- The Playwright idle stage covers the app shell and stable routes. Some initial dashboard and portal snapshots record loading. The supplemental populated and empty dashboards had zero visible loading skeletons.

### Page capture map

All rows have 390, 768 and 1440 px PNGs in light and dark. Statuses cover the requested document and any observed HTTP redirects. Error and overflow counts include repeat views in other galleries.

| Route                                   | Galleries                                            | HTTP     | Console / page error attempts | Overflow attempts |
| --------------------------------------- | ---------------------------------------------------- | -------- | ----------------------------: | ----------------: |
| `/`                                     | public, public-extra, domain-rewrite                 | 200      |                         1 / 0 |                 0 |
| `/activity`                             | owner, empty, owner-extra                            | 200      |                        18 / 0 |                 0 |
| `/analytics`                            | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/analytics/pulse`                      | owner, empty, owner-extra                            | 200      |                        14 / 0 |                 0 |
| `/client/auth`                          | public                                               | 200      |                         0 / 0 |                 0 |
| `/clients`                              | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/clients/[id]`                         | owner, owner-extra                                   | 200      |                        10 / 0 |                 0 |
| `/contacts`                             | owner, empty                                         | 200      |                        10 / 0 |                 0 |
| `/contracts`                            | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/contracts/[contractId]`               | owner, owner-extra                                   | 200      |                        18 / 0 |                 0 |
| `/contracts/templates`                  | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/csat/[token]`                         | public, outage                                       | 200      |                         0 / 0 |                 0 |
| `/dashboard`                            | owner, empty, outage-owner, owner-extra, empty-extra | 200, 503 |                        30 / 0 |                 0 |
| `/dashboard/notifications`              | owner, empty, owner-extra                            | 200      |                        16 / 2 |                 0 |
| `/digests`                              | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/domain-not-found`                     | public                                               | 200      |                         0 / 0 |                 0 |
| `/forgot-password`                      | public                                               | 200      |                         0 / 0 |                 0 |
| `/invite/accept`                        | public                                               | 200      |                         0 / 0 |                 0 |
| `/invoices`                             | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/invoices/[invoiceId]`                 | owner                                                | 200      |                         6 / 0 |                 0 |
| `/invoices/[invoiceId]/edit`            | owner                                                | 200      |                         6 / 0 |                 0 |
| `/invoices/create`                      | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/invoices/recurring`                   | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/login`                                | public, outage                                       | 200, 503 |                         6 / 0 |                 0 |
| `/messages`                             | owner, empty, owner-extra                            | 200      |                        22 / 0 |                 0 |
| `/notifications`                        | owner, empty                                         | 200      |                        12 / 2 |                 0 |
| `/onboarding`                           | public, onboarding                                   | 200      |                         0 / 0 |                 0 |
| `/onboarding/add-client`                | empty                                                | 200      |                         0 / 0 |                 0 |
| `/portal`                               | client, client-extra                                 | 200      |                        12 / 0 |                 0 |
| `/portal/digests`                       | client                                               | 200      |                         6 / 0 |                 0 |
| `/portal/documents`                     | client, client-extra                                 | 200      |                        12 / 0 |                 0 |
| `/portal/invoices`                      | client                                               | 200      |                         6 / 0 |                 2 |
| `/portal/invoices/[id]`                 | client                                               | 200      |                        12 / 0 |                 0 |
| `/portal/messages`                      | client, client-extra                                 | 200      |                        12 / 0 |                 0 |
| `/portal/onboarding`                    | client, client-extra                                 | 200      |                        12 / 0 |                 0 |
| `/portal/projects`                      | client                                               | 200      |                         6 / 0 |                 0 |
| `/portal/projects/[id]`                 | client                                               | 200      |                         6 / 0 |                 0 |
| `/portal/projects/[id]/files`           | client, client-extra                                 | 200      |                        18 / 6 |                 0 |
| `/portal/settings`                      | client                                               | 200      |                         6 / 0 |                 0 |
| `/portal/timeline`                      | client                                               | 200      |                         6 / 0 |                 0 |
| `/projects`                             | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/projects/[projectId]`                 | owner                                                | 200      |                         6 / 0 |                 0 |
| `/projects/[projectId]/files`           | owner, owner-extra                                   | 200      |                        10 / 0 |                 0 |
| `/projects/[projectId]/files/[assetId]` | owner, owner-extra                                   | 200      |                        16 / 0 |                 0 |
| `/projects/[projectId]/invoices`        | owner, owner-extra                                   | 200      |                         8 / 0 |                 0 |
| `/projects/templates`                   | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/reports`                              | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/settings`                             | owner-extra                                          | 200      |                         6 / 0 |                 0 |
| `/settings/appearance`                  | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/billing`                     | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/billing/connect/callback`    | owner, owner-extra                                   | 200      |                        10 / 0 |                 0 |
| `/settings/billing/connect/refresh`     | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/branding`                    | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/business`                    | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/domain`                      | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/notifications`               | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/profile`                     | owner                                                | 200      |                         6 / 0 |                 0 |
| `/settings/webhooks`                    | owner, owner-extra                                   | 200      |                        10 / 0 |                 0 |
| `/share/[token]`                        | public, outage, public-extra                         | 200      |                         0 / 0 |                 0 |
| `/sign-up`                              | public                                               | 200      |                         0 / 0 |                 0 |
| `/sign/[token]`                         | public, outage, public-extra                         | 200      |                         0 / 0 |                 0 |
| `/sign/[token]/success`                 | public, outage                                       | 200      |                         0 / 0 |                 0 |
| `/switch-org`                           | owner, empty, owner-extra                            | 200      |                        16 / 0 |                 0 |
| `/time`                                 | owner, empty                                         | 200      |                        12 / 0 |                 0 |
| `/update-password`                      | public, onboarding                                   | 200, 307 |                         0 / 0 |                 0 |
| `/verify`                               | public, public-extra                                 | 200      |                         0 / 0 |                 0 |
