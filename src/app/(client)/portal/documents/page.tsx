import { redirect } from "next/navigation";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { assets } from "@/db/schema";
import { createTRPCContext } from "@/lib/trpc/init";
import { DocumentsPageClient } from "./DocumentsPageClient";
import { getServerCaller } from "@/lib/trpc/server";
import { groupProjectDocuments } from "@/features/portal/lib/documents";

export const metadata = { title: "Documents" };

export default async function PortalDocumentsPage() {
  const session = await createTRPCContext();
  const caller = await getServerCaller();
  if (!session || !caller) redirect("/login");

  const documents = await caller.portal
    .activeProjects()
    .then(async (projects) => {
      if (projects.length === 0) return [];

      const rows = await withRLS(session, (tx) =>
        tx
          .select({
            projectId: assets.projectId,
            type: assets.type,
            count: count(),
          })
          .from(assets)
          .where(
            and(
              eq(assets.orgId, session.orgId),
              inArray(
                assets.projectId,
                projects.map(({ id }) => id),
              ),
              isNull(assets.deletedAt),
            ),
          )
          .groupBy(assets.projectId, assets.type),
      );
      return groupProjectDocuments(projects, rows);
    })
    .catch(() => null);

  return <DocumentsPageClient projects={documents} />;
}
