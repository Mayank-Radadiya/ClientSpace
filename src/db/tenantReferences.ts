import { and, eq } from "drizzle-orm";
import type { TransactionScope } from "./rls";
import { clients, orgMemberships, projects } from "./schema";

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

/** Check whether an active membership can still read organization data. */
export async function hasActiveOrgAccess(
  db: Pick<TransactionScope, "query">,
  { orgId, userId }: { orgId: string; userId: string },
) {
  const membership = await db.query.orgMemberships.findFirst({
    where: and(
      eq(orgMemberships.orgId, orgId),
      eq(orgMemberships.userId, userId),
    ),
    columns: { role: true },
  });
  if (!membership) return false;
  if (membership.role !== "client") return true;

  return !!(await db.query.clients.findFirst({
    where: and(
      eq(clients.orgId, orgId),
      eq(clients.userId, userId),
      eq(clients.status, "active"),
    ),
    columns: { id: true },
  }));
}
