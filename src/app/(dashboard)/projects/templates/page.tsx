import { redirect } from "next/navigation";
import { ProjectTemplates } from "@/features/project-templates/components/ProjectTemplates";
import { hasSelectedWorkspace } from "@/features/project-templates/server/workspace";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Project templates" };

export default async function ProjectTemplatesPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login?next=%2Fprojects%2Ftemplates");
  if (ctx.role === "client") redirect("/portal");
  if (!hasSelectedWorkspace(ctx)) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Project templates</h1>
        <p role="alert">
          Select an organization from the workspace menu to view its project
          templates.
        </p>
      </section>
    );
  }
  return (
    <ProjectTemplates
      key={`${ctx.orgId}:${ctx.userId}:${ctx.role}`}
      view={{ orgId: ctx.orgId, userId: ctx.userId }}
      canManage={ctx.role === "owner" || ctx.role === "admin"}
    />
  );
}
