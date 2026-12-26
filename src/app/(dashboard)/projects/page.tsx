import Link from "next/link";
import { redirect } from "next/navigation";
import { ProjectList } from "../../../features/projects/components/ProjectList";
import { createTRPCContext } from "@/lib/trpc/init";
import { projectRouter } from "@/features/projects/server/router";
import { PageLayout } from "../_components/PageLayout";

export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const ctx = await createTRPCContext();
  if (!ctx || !ctx.orgId) redirect("/onboarding");

  const bootstrap = await projectRouter
    .createCaller(ctx)
    .getBootstrap({})
    .catch(() => undefined);

  return (
    <PageLayout bleed>
      <div className="flex justify-end">
        <Link
          href="/projects/templates"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2"
        >
          Project templates
        </Link>
      </div>
      <ProjectList bootstrap={bootstrap} userRole={ctx.role} />
    </PageLayout>
  );
}
