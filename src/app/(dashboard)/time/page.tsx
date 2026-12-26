import { redirect } from "next/navigation";
import { TimeWorkspace } from "@/features/time-tracking/components/TimeWorkspace";
import { timeQueryScope } from "@/features/time-tracking/server/access";
import { projectIdInput } from "@/features/time-tracking/schemas";
import { geistSans } from "@/lib/fonts";
import { getUser } from "@/lib/auth/getUser";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Time tracking" };

export default async function TimePage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string | string[] }>;
}) {
  const ctx = await createTRPCContext();
  if (!ctx) redirect((await getUser()) ? "/onboarding" : "/login");
  if (ctx.role === "client") redirect("/portal");
  const { projectId } = await searchParams;
  const initialProject = projectIdInput.safeParse({ projectId });
  const initialProjectId = initialProject.data?.projectId;
  const scope = timeQueryScope(ctx);

  return (
    <TimeWorkspace
      key={`${scope}/${initialProjectId ?? "all"}`}
      scope={scope}
      fontClassName={geistSans.className}
      initialProjectId={initialProjectId}
      canManage={ctx.role === "owner" || ctx.role === "admin"}
    />
  );
}
