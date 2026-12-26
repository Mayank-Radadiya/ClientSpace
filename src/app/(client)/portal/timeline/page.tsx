import { TRPCError } from "@trpc/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MilestoneTimeline } from "@/features/portal-hub/components/MilestoneTimeline";
import { RetryButton } from "@/features/portal-hub/components/RetryButton";
import { timelineInput } from "@/features/portal-hub/server/timeline";
import { getServerCaller } from "@/lib/trpc/server";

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
    <div className="w-full max-w-4xl min-w-0 space-y-5">
      <header className="space-y-2">
        <Link
          href="/portal"
          className="text-foreground focus-visible:outline-ring rounded-sm text-sm font-medium underline decoration-[color:var(--portal-accent,var(--primary))] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Back to portal
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          Milestone timeline
        </h1>
      </header>
      {result === "workspace" ? (
        <div className="bg-card space-y-2 rounded-xl border p-5 text-sm">
          <p role="alert">Sign in again to open your workspace timeline.</p>
          <Link
            href={login}
            className="text-foreground focus-visible:outline-ring rounded-sm font-medium underline decoration-[color:var(--portal-accent,var(--primary))] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Sign in
          </Link>
        </div>
      ) : result ? (
        <MilestoneTimeline data={result} page={page} />
      ) : (
        <div className="bg-card flex flex-wrap items-center gap-3 rounded-xl border p-5">
          <p role="status" className="text-muted-foreground text-sm">
            Couldn’t load the milestone timeline.
          </p>
          <RetryButton />
        </div>
      )}
    </div>
  );
}
