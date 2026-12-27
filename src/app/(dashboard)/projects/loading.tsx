import { Skeleton } from "@/components/ui/skeleton";
import { ProjectsStatsSkeleton } from "@/features/projects/components/ProjectsStats";
import { ProjectCardSkeleton } from "@/features/projects/components/project-card/ProjectCardSkeleton";
import { PageLayout } from "../_components/PageLayout";

export default function Loading() {
  return (
    <PageLayout bleed>
      <div role="status" className="space-y-6">
        <span className="sr-only">Loading projects</span>
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-5 w-40" />
            </div>
            <Skeleton className="h-9 w-64 max-w-full" />
          </div>
          <div className="bg-card space-y-2 rounded-(--radius-panel) border p-3 shadow-(--shadow-panel)">
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-10 flex-[1_1_16rem]" />
              <Skeleton className="h-10 w-20" />
              <Skeleton className="h-10 w-20" />
            </div>
            <div className="flex flex-wrap gap-1 pt-1">
              {Array.from({ length: 7 }, (_, index) => (
                <Skeleton key={index} className="h-8 w-16" />
              ))}
            </div>
          </div>
        </div>
        <ProjectsStatsSkeleton />
        <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">
          {Array.from({ length: 6 }, (_, index) => (
            <ProjectCardSkeleton key={index} viewMode="grid" />
          ))}
        </div>
      </div>
    </PageLayout>
  );
}
