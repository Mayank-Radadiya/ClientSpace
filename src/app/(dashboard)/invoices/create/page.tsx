import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, projects } from "@/db/schema";
import { createTRPCContext } from "@/lib/trpc/init";
import { listInvoicesSchema } from "@/features/invoices/schemas";
import { InvoiceCreateClient } from "./InvoiceCreateClient";

export const metadata = { title: "Create Invoice" };

export default async function CreateInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{
    clientId?: string | string[];
    projectId?: string | string[];
  }>;
}) {
  const ctx = await createTRPCContext();
  if (!ctx || !ctx.orgId) redirect("/onboarding");

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    redirect("/invoices");
  }

  // Fetch dropdown data server-side
  const [orgClients, orgProjects] = await Promise.all([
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
  ]);

  const requested = await searchParams;
  const requestedClient = listInvoicesSchema.shape.clientId.safeParse(
    requested.clientId,
  );
  const requestedProject = listInvoicesSchema.shape.projectId.safeParse(
    requested.projectId,
  );
  const client = orgClients.find(({ id }) => id === requestedClient.data);
  const project = orgProjects.find(
    ({ id, clientId }) =>
      id === requestedProject.data &&
      (client
        ? clientId === client.id
        : orgClients.some(({ id }) => id === clientId)),
  );

  return (
    <InvoiceCreateClient
      clients={orgClients}
      projects={orgProjects}
      defaultClientId={client?.id ?? project?.clientId}
      defaultProjectId={project?.id}
    />
  );
}
