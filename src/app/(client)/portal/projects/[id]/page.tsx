import { z } from "zod";
import { notFoundOnInaccessible } from "@/features/portal/server/route-errors";
import { connection } from "next/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatPortalDate } from "@/features/portal/lib/calendar";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Circle,
  FolderOpen,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getServerCaller } from "@/trpc/server";
import { createTRPCContext } from "@/lib/trpc/init";
import { withRLS } from "@/db/createDrizzleClient";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ClientPortalPresenceWidget } from "@/features/projects/presence/ClientPortalPresenceWidget";

type ProjectDetailPageProps = {
  params: Promise<{ id: string }>;
};

function getStatusVariant(status: string) {
  switch (status) {
    case "completed":
      return "success" as const;
    case "review":
      return "warning" as const;
    case "on_hold":
      return "info" as const;
    default:
      return "outline" as const;
  }
}

export default async function PortalProjectDetailPage({
  params,
}: ProjectDetailPageProps) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const caller = await getServerCaller();

  if (!caller) redirect("/login");

  const project = await caller.portal
    .projectById({ projectId: id })
    .catch(notFoundOnInaccessible);

  if (!project) {
    notFound();
  }

  // Fetch current user identity for presence tracking
  // SECURITY: Only name + avatarUrl — no email or sensitive data
  const ctx = await createTRPCContext();
  let currentUserId = "";
  let currentUserName = "Client";
  let currentUserAvatarUrl: string | null = null;

  if (ctx) {
    currentUserId = ctx.userId;
    try {
      const userProfile = await withRLS(
        { userId: ctx.userId, orgId: ctx.orgId },
        async (tx) => {
          return tx.query.users.findFirst({
            where: eq(users.id, ctx.userId),
            columns: { name: true, avatarUrl: true },
          });
        },
      );
      if (userProfile) {
        currentUserName = userProfile.name;
        currentUserAvatarUrl = userProfile.avatarUrl ?? null;
      }
    } catch (err) {
      console.error(
        "[PortalProjectDetailPage] Failed to fetch user profile for presence:",
        err,
      );
    }
  }

  await connection();
  const joinedAt = new Date().getTime();

  const totalMilestones = project.milestones.length;
  const completedMilestones = project.milestones.filter(
    (m) => m.completed,
  ).length;
  const progress =
    totalMilestones > 0
      ? Math.round((completedMilestones / totalMilestones) * 100)
      : 0;

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        href="/portal/projects"
        className="portal-accent-text inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to projects
      </Link>

      {/* Presence Widget — shows agency members who are online */}
      {currentUserId && (
        <ClientPortalPresenceWidget
          projectId={id}
          currentUser={{
            userId: currentUserId,
            name: currentUserName,
            avatarUrl: currentUserAvatarUrl,
            activeTab: "overview",
            joinedAt,
            isClient: true,
          }}
        />
      )}

      <header className="border-border flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-foreground text-2xl font-semibold tracking-tight wrap-anywhere">
              {project.name}
            </h1>
            <Badge
              dot
              variant={getStatusVariant(project.status)}
              className="capitalize"
            >
              {project.status.replace(/_/g, " ")}
            </Badge>
          </div>
          {project.description && (
            <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
              {project.description}
            </p>
          )}
        </div>

        <Button asChild className="shrink-0 pointer-coarse:min-h-11">
          <Link href={`/portal/projects/${project.id}/files`}>
            <FolderOpen className="size-4" aria-hidden="true" />
            View files
          </Link>
        </Button>
      </header>

      {/* Summary card */}
      <div className="bg-card border-border grid gap-5 rounded-xl border p-5 shadow-(--shadow-panel) sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Calendar className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-muted-foreground text-xs font-medium">
              Target deadline
            </p>
            <p className="text-foreground mt-0.5 text-sm font-semibold tabular-nums">
              {formatPortalDate(project.deadline)}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-muted-foreground font-medium">
              Milestone progress
            </span>
            <span className="text-foreground font-semibold">
              {completedMilestones}/{totalMilestones} ({progress}%)
            </span>
          </div>
          <div className="bg-muted h-2 w-full overflow-hidden rounded-full">
            <div
              className="portal-accent-fill h-full rounded-full transition-[width] duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Milestones */}
      <section className="space-y-3" aria-labelledby="milestones-heading">
        <div className="flex items-center justify-between">
          <h2
            id="milestones-heading"
            className="text-foreground text-base font-semibold"
          >
            Milestones
          </h2>
          <Link
            href="/portal/timeline"
            className="portal-accent-text text-xs font-medium"
          >
            View full timeline
          </Link>
        </div>

        {project.milestones.length === 0 ? (
          <p className="text-muted-foreground bg-card border-border rounded-xl border p-5 text-sm shadow-(--shadow-panel)">
            This project has no milestones yet.
          </p>
        ) : (
          <ul className="bg-card border-border divide-border divide-y rounded-xl border shadow-(--shadow-panel)">
            {project.milestones.map((milestone) => (
              <li
                key={milestone.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5 text-sm sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {milestone.completed ? (
                    <CheckCircle2
                      className="text-success size-4 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={
                      milestone.completed
                        ? "text-muted-foreground line-through"
                        : "text-foreground font-medium"
                    }
                  >
                    {milestone.title}
                  </span>
                </div>
                <Badge
                  dot
                  size="sm"
                  variant={milestone.completed ? "success" : "outline"}
                >
                  {milestone.completed ? "Completed" : "Upcoming"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
