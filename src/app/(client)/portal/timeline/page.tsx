import { TRPCError } from "@trpc/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { MilestoneTimeline } from "@/features/portal-hub/components/MilestoneTimeline";
import { RetryButton } from "@/features/portal-hub/components/RetryButton";
import { timelineInput } from "@/features/portal-hub/server/timeline";
import { getServerCaller } from "@/trpc/server";

export const metadata = { title: "Milestone timeline" };

export default async function PortalTimelinePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const login = "/login?next=%2Fportal%2Ftimeline";
  const caller = await getServerCaller();
  if (!caller) redirect(login);

  const { page: rawPage } = await searchParams;
  const page =
    timelineInput.safeParse({
      page: typeof rawPage === "string" ? Number(rawPage) : 1,
    }).data?.page ?? 1;
  const result = await caller.portalHub
    .timeline({ page })
    .catch((error: unknown) => {
      if (error instanceof TRPCError) {
        if (error.code === "FORBIDDEN") notFound();
        if (error.code === "UNAUTHORIZED") return "workspace" as const;
      }
      return null;
    });

  return (
    <div className="w-full max-w-4xl min-w-0 space-y-6">
      <Link
        href="/portal"
        className="portal-accent-text inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to portal
      </Link>

      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Milestone timeline
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Track completed, active, and upcoming milestones across your projects.
        </p>
      </header>

      {result === "workspace" ? (
        <div className="bg-card border-border space-y-2 rounded-xl border p-5 text-sm shadow-(--shadow-panel)">
          <p role="alert">Sign in again to open your workspace timeline.</p>
          <Link
            href={login}
            className="portal-accent-text inline-block font-medium"
          >
            Sign in
          </Link>
        </div>
      ) : result ? (
        <MilestoneTimeline data={result} page={page} />
      ) : (
        <div className="bg-card border-border flex flex-wrap items-center justify-between gap-3 rounded-xl border p-5 shadow-(--shadow-panel)">
          <p role="status" className="text-muted-foreground text-sm">
            Couldn’t load the milestone timeline.
          </p>
          <RetryButton />
        </div>
      )}
    </div>
  );
}
