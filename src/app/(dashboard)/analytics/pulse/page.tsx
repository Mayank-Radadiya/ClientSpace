import Link from "next/link";
import { redirect } from "next/navigation";
import { switchOrgAction } from "@/components/global/org-switcher/actions";
import { Button } from "@/components/ui/button";
import { createTRPCContext } from "@/lib/trpc/init";
import { CsatPulseCard } from "@/features/csat/components/CsatPulseCard";
import { isSurveyTeamRole } from "@/features/csat/server/send-survey";

export const metadata = { title: "Client pulse" };

export default async function PulsePage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (!isSurveyTeamRole(ctx.role)) redirect("/portal");
  const workspace = { orgId: ctx.orgId, userId: ctx.userId };
  const workspaceName = ctx.availableOrgs.find(
    (org) => org.orgId === workspace.orgId,
  )?.orgName;

  return (
    <section
      aria-labelledby="client-pulse-heading"
      className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6"
    >
      <div className="space-y-2">
        <Link
          href="/analytics"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex rounded text-sm underline-offset-4 hover:underline focus-visible:ring-2"
        >
          Analytics
        </Link>
        <h1
          id="client-pulse-heading"
          className="text-2xl font-semibold tracking-tight"
        >
          Client pulse
        </h1>
      </div>
      {ctx.activeOrgId === ctx.orgId ? (
        <CsatPulseCard
          key={`${ctx.orgId}:${ctx.userId}`}
          workspace={workspace}
        />
      ) : (
        <form
          action={switchOrgAction.bind(
            null,
            workspace.orgId,
            "/analytics/pulse",
          )}
          className="space-y-3"
        >
          <p id="pulse-workspace" className="text-muted-foreground text-sm">
            Confirm {workspaceName ?? "your workspace"} to view survey
            responses.
          </p>
          <Button type="submit" aria-describedby="pulse-workspace">
            Confirm workspace
          </Button>
        </form>
      )}
    </section>
  );
}
