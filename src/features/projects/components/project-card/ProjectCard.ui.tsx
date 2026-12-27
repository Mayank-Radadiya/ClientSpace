"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Eye, FileText, MoreHorizontal, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { PRIORITY_CONFIG } from "./ProjectCard.constants";
import type { getProjectCardViewModel } from "./ProjectCard.logic";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "./StatusBadge";

type ProjectCardViewModel = ReturnType<typeof getProjectCardViewModel>;

type ProjectCardUIProps = {
  vm: ProjectCardViewModel;
  viewMode: "grid" | "list";
  canManage: boolean;
  canInvoice: boolean;
};

function ProjectCardMenu({
  vm,
  canManage,
  canInvoice,
}: Pick<ProjectCardUIProps, "vm" | "canManage" | "canInvoice">) {
  const detail = `/projects/${vm.project.id}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${vm.project.name}`}
        className="text-muted-foreground hover:bg-muted focus-visible:ring-ring relative z-20 flex size-8 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 pointer-coarse:size-11"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canManage && (
          <DropdownMenuItem asChild>
            <Link href={`${detail}?edit=1`}>
              <Pencil />
              Edit
            </Link>
          </DropdownMenuItem>
        )}
        {canInvoice && (
          <DropdownMenuItem asChild>
            <Link href={`/invoices/create?projectId=${vm.project.id}`}>
              <FileText />
              Invoice
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={detail}>
            <Eye />
            View
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const cardLink =
  "outline-none after:absolute after:inset-0 after:z-10 after:rounded-(--radius-panel) focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring";

function ProjectProgress({ value }: { value: number }) {
  return (
    <div className="bg-muted h-[3px] overflow-hidden rounded-full" aria-hidden>
      <div
        className="h-full origin-left rounded-full bg-(--accent-blue) duration-(--duration-slow) ease-(--ease-out-quart) motion-safe:transition-transform"
        style={{ transform: `scaleX(${value / 100})` }}
      />
    </div>
  );
}

function ClientIdentity({ vm }: { vm: ProjectCardViewModel }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className="bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-medium"
      >
        {vm.clientInitials}
      </span>
      <span
        className="text-muted-foreground truncate text-xs"
        title={vm.clientName}
      >
        {vm.clientName}
      </span>
    </div>
  );
}

export function ProjectCardUI({
  vm,
  viewMode,
  canManage,
  canInvoice,
}: ProjectCardUIProps) {
  const router = useRouter();
  const { project, progressValue, timelineLabel, budgetFormatted } = vm;
  const detail = `/projects/${project.id}`;
  const menu = (
    <ProjectCardMenu vm={vm} canManage={canManage} canInvoice={canInvoice} />
  );
  const status = (
    <StatusBadge status={project.status} isOverdue={project.isOverdue} />
  );
  const priority = (
    <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
      <span
        aria-hidden
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          PRIORITY_CONFIG[project.priority].dot,
        )}
      />
      {vm.priorityLabel}
    </span>
  );
  const deadline = (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 text-xs tabular-nums",
        project.isOverdue ? "text-destructive" : "text-muted-foreground",
      )}
    >
      <Calendar aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate" title={timelineLabel}>
        {timelineLabel}
      </span>
    </span>
  );
  const budget = budgetFormatted ?? "—";

  return (
    <article
      data-interactive="true"
      onMouseEnter={() => {
        if (window.innerWidth >= 1024) router.prefetch(detail);
      }}
      className="group bg-card relative h-full min-w-0 rounded-(--radius-panel) border shadow-(--shadow-panel) duration-(--duration-base) ease-(--ease-out-quart) hover:border-(--border-strong) hover:shadow-(--shadow-lift) motion-safe:transition-[transform,border-color,box-shadow] motion-safe:hover:-translate-y-0.5"
    >
      {viewMode === "list" ? (
        <div className="flex items-center gap-3 px-4 py-2 lg:gap-5">
          <h3 className="min-w-0 flex-1 truncate text-sm font-medium group-hover:text-(--link)">
            <Link href={detail} className={cardLink}>
              {project.name}
            </Link>
          </h3>
          <div className="hidden w-36 min-w-0 lg:block">
            <ClientIdentity vm={vm} />
          </div>
          {status}
          <div className="hidden items-center gap-4 xl:flex">
            {priority}
            {deadline}
            <span className="min-w-14 text-right text-sm font-medium tabular-nums">
              {budget}
            </span>
            {progressValue !== null && (
              <div className="flex w-24 items-center gap-2 text-xs tabular-nums">
                <div className="min-w-0 flex-1">
                  <ProjectProgress value={progressValue} />
                </div>
                <span>{progressValue}%</span>
              </div>
            )}
          </div>
          {menu}
        </div>
      ) : (
        <div className="flex h-full min-h-44 flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <ClientIdentity vm={vm} />
            {menu}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <h3 className="min-w-0 text-base font-semibold wrap-anywhere group-hover:text-(--link)">
              <Link href={detail} className={cardLink}>
                {project.name}
              </Link>
            </h3>
            {status}
          </div>
          {progressValue !== null && (
            <div className="space-y-1.5">
              <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
                <span>Progress</span>
                <span>{progressValue}%</span>
              </div>
              <ProjectProgress value={progressValue} />
            </div>
          )}
          <div className="mt-auto grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t pt-3">
            {priority}
            {deadline}
            <span className="text-right text-sm font-medium tabular-nums">
              {budget}
            </span>
          </div>
        </div>
      )}
    </article>
  );
}
