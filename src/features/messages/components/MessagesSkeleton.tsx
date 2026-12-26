import { Skeleton } from "@/components/ui/skeleton";
import { geistSans } from "@/lib/fonts";
import { cn } from "@/lib/utils";

export function ThreadListSkeleton() {
  return (
    <div role="status" className="divide-y">
      <span className="sr-only">Loading conversations</span>
      {[1, 2, 3, 4].map((row) => (
        <div className="space-y-2 p-4" key={row}>
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      ))}
    </div>
  );
}

export function ThreadSkeleton() {
  return (
    <div role="status" className="space-y-4 p-4">
      <span className="sr-only">Loading messages</span>
      <Skeleton className="h-14 w-2/3" />
      <Skeleton className="ml-auto h-20 w-2/3" />
      <Skeleton className="h-12 w-1/2" />
    </div>
  );
}

export function MessagesSkeleton() {
  return (
    <section className={cn(geistSans.className, "min-w-0 space-y-4")}>
      <h1 className="text-[28px] font-semibold tracking-tight">Messages</h1>
      <div className="bg-card grid min-h-96 overflow-hidden rounded-[10px] border lg:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)]">
        <ThreadListSkeleton />
        <div className="hidden border-l lg:block">
          <ThreadSkeleton />
        </div>
      </div>
    </section>
  );
}
