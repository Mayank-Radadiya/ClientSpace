import { createTRPCRouter } from "./init";
// eslint-disable-next-line boundaries/element-types -- The tRPC root composes feature routers.
import { messagesRouter } from "@/features/messages/server/router";
import { projectRouter } from "@/features/projects/server/router";
import { authRouter } from "@/features/auth/server/router";
import { fileRouter } from "@/features/files/server/router";
import { invoiceRouter } from "@/features/invoices/server/router";
import { dashboardRouter } from "@/features/dashboard/server/router";
import { portalRouter } from "@/features/portal/server/router";
// eslint-disable-next-line boundaries/element-types -- The tRPC root composes feature routers.
import { portalHubRouter } from "@/features/portal-hub/server/router";
import { activityRouter } from "@/features/activity/server/router";
import { commentsRouter } from "@/features/comments/server/router";
import { analyticsRouter } from "@/features/analytics/server/router";
// eslint-disable-next-line boundaries/element-types -- The tRPC root composes feature routers.
import { csatRouter } from "@/features/csat/server/router";
import { clientRouter } from "@/features/clients/server/router";
import { clientNotesRouter } from "@/features/clients/server/clientNotesRouter";
import { billingRouter } from "@/features/billing/server/router";
import { contractsRouter } from "@/features/contracts/server/router";
// eslint-disable-next-line boundaries/element-types -- The tRPC root composes feature routers.
import { contractTemplatesRouter } from "@/features/contract-templates/server/router";
import { customDomainRouter } from "@/features/organizations/server/router";
import { organizationsRouter } from "@/features/settings/server/organizationsRouter";
import { notificationsRouter } from "@/features/notifications/server/router";
import { contactsRouter } from "@/features/contacts/server/router";
import { shareLinksRouter } from "@/features/share-links/server/router";

// Pluralized cached routers
import { projectsRouter } from "@/features/projects/server/projectsRouter";
import { filesRouter } from "@/features/files/server/filesRouter";
import { invoicesRouter } from "@/features/invoices/server/invoicesRouter";

// v4 routers
import { milestonesRouter } from "@/features/projects/server/milestonesRouter";
import { projectNotesRouter } from "@/features/projects/server/projectNotesRouter";
// eslint-disable-next-line boundaries/element-types -- The tRPC composition root mounts feature routers.
import { timeTrackingRouter } from "@/features/time-tracking/server/router";
// eslint-disable-next-line boundaries/element-types -- The tRPC composition root mounts feature routers.
import { recurringInvoicesRouter } from "@/features/recurring-invoices/server/router";

// eslint-disable-next-line boundaries/element-types -- The tRPC composition root mounts feature routers.
import { webhooksRouter } from "@/features/webhooks/server/router";
// eslint-disable-next-line boundaries/element-types -- The tRPC composition root mounts feature routers.
import { projectTemplatesRouter } from "@/features/project-templates/server/router";
// eslint-disable-next-line boundaries/element-types -- The tRPC composition root mounts feature routers.
import { statusDigestsRouter } from "@/features/status-digests/server/router";

export const appRouter = createTRPCRouter({
  // Pluralized cached routers
  projects: projectsRouter,
  files: filesRouter,
  invoices: invoicesRouter,

  // v4 feature routers
  milestones: milestonesRouter,
  projectNotes: projectNotesRouter,
  projectTemplates: projectTemplatesRouter,
  timeTracking: timeTrackingRouter,
  recurringInvoices: recurringInvoicesRouter,
  statusDigests: statusDigestsRouter,

  // Compatibility singular stubs delegating to plurals
  project: projectRouter,
  file: fileRouter,
  invoice: invoiceRouter,

  auth: authRouter,
  dashboard: dashboardRouter,
  portal: portalRouter,
  portalHub: portalHubRouter,
  activity: activityRouter,
  comments: commentsRouter,
  analytics: analyticsRouter,
  csat: csatRouter,
  clients: clientRouter,
  clientNotes: clientNotesRouter,
  billing: billingRouter,
  contracts: contractsRouter,
  contractTemplates: contractTemplatesRouter,
  organizations: organizationsRouter,
  customDomain: customDomainRouter,
  notifications: notificationsRouter,
  contacts: contactsRouter,
  messages: messagesRouter,
  shareLinks: shareLinksRouter,
  webhooks: webhooksRouter,
});

export type AppRouter = typeof appRouter;
