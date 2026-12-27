import Link from "next/link";
import { ArrowRight, BellRing } from "lucide-react";

interface WhatHappensNextBannerProps {
  projects: Array<{ id: string; name: string; status: string }>;
}

export function WhatHappensNextBanner({
  projects,
}: WhatHappensNextBannerProps) {
  const reviewProject = projects.find((project) => project.status === "review");

  if (!reviewProject) return null;

  return (
    <div className="bg-warning-soft border-warning/30 rounded-xl border p-4 shadow-(--shadow-panel)">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <BellRing className="text-warning size-4" aria-hidden="true" />
            <p className="text-warning text-sm font-semibold">Action needed</p>
          </div>
          <p className="text-foreground text-sm">
            <span className="font-medium">{reviewProject.name}</span> is ready
            for your feedback.
          </p>
        </div>
        <Link
          href={`/portal/projects/${reviewProject.id}/files`}
          className="portal-accent-text inline-flex items-center gap-1 text-sm font-medium"
        >
          Review files
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
