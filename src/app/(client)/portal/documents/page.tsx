import { redirect } from "next/navigation";
import { DocumentsPageClient } from "./DocumentsPageClient";
import { getServerCaller } from "@/lib/trpc/server";
import { groupDocumentCategories } from "@/features/portal/lib/documents";

export const metadata = { title: "Documents" };

export default async function PortalDocumentsPage() {
  const caller = await getServerCaller();
  if (!caller) redirect("/login");

  const documents = await caller.portal
    .activeProjects()
    .then((projects) =>
      Promise.all(
        projects.map(async ({ id, name }) => {
          const assets = await caller.portal.projectAssets({ projectId: id });
          return { id, name, categories: groupDocumentCategories(assets) };
        }),
      ),
    )
    .catch(() => null);

  return <DocumentsPageClient projects={documents} />;
}
