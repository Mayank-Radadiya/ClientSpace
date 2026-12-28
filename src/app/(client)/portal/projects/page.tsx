import { redirect } from "next/navigation";
import { getServerCaller } from "@/trpc/server";
import { ProjectsPageClient } from "./ProjectsPageClient";

export const metadata = { title: "Projects" };

export default async function PortalProjectsPage() {
  const caller = await getServerCaller();
  if (!caller) redirect("/login");

  const projects = await caller.portal.activeProjects();

  return (
    <ProjectsPageClient
      projects={projects}
      today={new Date().toISOString().slice(0, 10)}
    />
  );
}
