import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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
      className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-w-11"
    >
      <div className="space-y-2">
        <Link
          href="/analytics"
          className="text-link hover:bg-accent-blue-soft transition-control inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm pointer-coarse:min-h-11"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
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
          className="bg-card space-y-3 rounded-xl border p-4 shadow-(--shadow-panel)"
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
