// src/app/(dashboard)/projects/[projectId]/invoices/page.tsx
// Project-scoped invoices page with financial summary

import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { getQueryClient } from "@/lib/trpc/query-client";
import { trpc } from "@/lib/trpc/client";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getServerCaller } from "@/lib/trpc/server";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, projects } from "@/db/schema";
import { createTRPCContext } from "@/lib/trpc/init";

// Components
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ProjectInvoicesPageClient } from "@/features/invoices/components/ProjectInvoicesPageClient";

// The route refresh must see the committed invoice before the data cache catches up.
export const fetchCache = "force-no-store";

type InvoicesPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function ProjectInvoicesPage({
  params,
}: InvoicesPageProps) {
  const { projectId } = await params;

  // Get context for auth and org
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");

  // Get caller for data fetching
  const caller = await getServerCaller();
  if (!caller) notFound();

  // Fetch project details
  const project = await caller.project
    .getById({ id: projectId })
    .catch(() => null);
  if (!project) notFound();

  // Fetch clients and projects for the invoice builder
  const [orgClients, orgProjects, projectInvoices] = await Promise.all([
    withRLS(ctx, async (tx) =>
      tx
        .select({
          id: clients.id,
          companyName: clients.companyName,
          contactName: clients.contactName,
          email: clients.email,
        })
        .from(clients)
        .where(eq(clients.orgId, ctx.orgId)),
    ),
    withRLS(ctx, async (tx) =>
      tx
        .select({
          id: projects.id,
          clientId: projects.clientId,
          name: projects.name,
        })
        .from(projects)
        .where(eq(projects.orgId, ctx.orgId)),
    ),
    caller.invoices.list({ projectId }).catch(() => undefined),
  ]);

  const queryClient = getQueryClient();
  if (projectInvoices) {
    queryClient.setQueryData(
      getQueryKey(trpc.invoices.list, { projectId }, "query"),
      projectInvoices,
    );
  }

  return (
    <div className="bg-background flex h-full w-full flex-col overflow-hidden">
      {/* ── Page Header ─────────────────────────────────────────────── */}
      <header className="border-border bg-background flex shrink-0 flex-col gap-4 border-b px-6 py-5">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink
                href="/projects"
                className="hover:text-foreground transition-colors"
              >
                Projects
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                href={`/projects/${projectId}`}
                className="hover:text-foreground max-w-50 truncate transition-colors hover:cursor-pointer"
              >
                {project.name}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="text-primary">Invoices</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      {/* ── Main Content ────────────────────────────────────────────── */}
      <main className="bg-muted/10 flex min-h-0 flex-1 overflow-auto">
        <HydrationBoundary state={dehydrate(queryClient)}>
          <ProjectInvoicesPageClient
            projectId={project.id}
            clientId={project.clientId}
            clients={orgClients}
            projects={orgProjects}
            userRole={ctx.role}
          />
        </HydrationBoundary>
      </main>
    </div>
  );
}
