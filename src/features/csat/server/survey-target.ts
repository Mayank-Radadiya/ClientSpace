import { and, eq, ne } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { clients, projects } from "@/db/schema";
import type { SurveyTarget } from "./token";

/** Look up the current eligible project-client relationship within one tenant. */
export async function findSurveyTarget(
  tx: TransactionScope,
  target: Pick<SurveyTarget, "orgId" | "projectId"> & { clientId?: string },
  use: "view" | "submit" | "send" | "completion",
) {
  const query = tx
    .select({
      orgId: projects.orgId,
      projectId: projects.id,
      clientId: clients.id,
      projectName: projects.name,
      email: clients.email,
    })
    .from(projects)
    .innerJoin(
      clients,
      and(eq(clients.id, projects.clientId), eq(clients.orgId, projects.orgId)),
    )
    .where(
      and(
        eq(projects.orgId, target.orgId),
        eq(projects.id, target.projectId),
        target.clientId ? eq(clients.id, target.clientId) : undefined,
        use === "completion"
          ? eq(projects.status, "completed")
          : ne(projects.status, "archived"),
        eq(clients.status, "active"),
        ne(clients.lifecycleStatus, "archived"),
      ),
    )
    .limit(1);

  // Share locks serialize revocation, reassignment and archive with insertion
  // while permitting concurrent responders to contend on the unique index.
  const [match] = await (use === "submit" ? query.for("share") : query);
  return match;
}
