import { Skeleton } from "@/components/ui/skeleton";

export function ProjectCardSkeleton({
  viewMode,
}: {
  viewMode: "grid" | "list";
}) {
  if (viewMode === "list") {
    return (
      <div
        aria-hidden
        className="bg-card flex h-[50px] items-center gap-3 rounded-(--radius-panel) border px-4 shadow-(--shadow-panel)"
      >
        <Skeleton className="h-4 w-36" />
        <Skeleton className="ml-auto h-5 w-20 rounded-full" />
        <Skeleton className="size-8" />
      </div>
    );
  }

  return (
    <div
      aria-hidden
      className="bg-card flex min-h-44 flex-col gap-3 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)"
    >
      <div className="flex items-center gap-2">
        <Skeleton className="size-7" />
        <Skeleton className="h-3 w-24" />
        <Skeleton className="ml-auto size-8" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <div className="space-y-1.5">
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-[3px] w-full" />
      </div>
      <div className="mt-auto flex justify-between border-t pt-3">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-10" />
      </div>
    </div>
  );
}
