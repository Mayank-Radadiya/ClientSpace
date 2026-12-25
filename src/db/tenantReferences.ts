import { and, eq } from "drizzle-orm";
import type { TransactionScope } from "./rls";
import { clients, projects } from "./schema";

/** Resolve a client reference inside the caller's active organization. */
export function findOrgClient(
  db: Pick<TransactionScope, "query">,
  orgId: string,
  clientId: string,
) {
  return db.query.clients.findFirst({
    where: and(eq(clients.id, clientId), eq(clients.orgId, orgId)),
    columns: { id: true },
  });
}

/** Resolve an accessible project reference inside the caller's active organization. */
export function findOrgProject(
  db: Pick<TransactionScope, "query">,
  orgId: string,
  projectId: string,
) {
  return db.query.projects.findFirst({
    where: and(eq(projects.id, projectId), eq(projects.orgId, orgId)),
    columns: { id: true },
  });
}
