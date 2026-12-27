// src/app/(dashboard)/projects/[projectId]/invoices/page.tsx
// Project-scoped invoices page with financial summary

import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getServerCaller } from "@/trpc/server";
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

  return (
    <div className="bg-background flex h-full w-full flex-col overflow-hidden">
      {/* ── Page Header ─────────────────────────────────────────────── */}
      <header className="bg-background flex min-w-0 shrink-0 flex-col gap-3 border-b px-4 py-3 sm:px-6">
        <Breadcrumb>
          <BreadcrumbList className="gap-1.5">
            <BreadcrumbItem>
              <BreadcrumbLink
                href="/projects"
                className="text-(--link) underline-offset-4 hover:underline"
              >
                Projects
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                href={`/projects/${projectId}`}
                className="block max-w-[min(42vw,15rem)] truncate text-(--link) underline-offset-4 hover:underline"
              >
                {project.name}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Invoices</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      {/* ── Main Content ────────────────────────────────────────────── */}
      <main className="bg-background flex min-h-0 min-w-0 flex-1 overflow-auto md:max-lg:[&>div]:px-4">
        <ProjectInvoicesPageClient
          projectId={project.id}
          clientId={project.clientId}
          clients={orgClients}
          projects={orgProjects}
          userRole={ctx.role}
          invoices={projectInvoices?.items ?? null}
        />
      </main>
    </div>
  );
}
