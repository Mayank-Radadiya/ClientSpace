import { Skeleton } from "@/components/ui/skeleton";
import styles from "./messages.module.css";

export function ThreadListSkeleton() {
  return (
    <div role="status" className="divide-y">
      <span className="sr-only">Loading conversations</span>
      {[1, 2, 3, 4].map((row) => (
        <div className="min-h-19 space-y-2 px-4 py-3" key={row}>
          <div className="flex justify-between gap-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-10" />
          </div>
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      ))}
    </div>
  );
}

export function ThreadSkeleton() {
  return (
    <div role="status" className="space-y-4 p-4 sm:p-5">
      <span className="sr-only">Loading messages</span>
      <Skeleton className="h-14 w-2/3" />
      <Skeleton className="ml-auto h-20 w-2/3" />
      <Skeleton className="h-12 w-1/2" />
    </div>
  );
}

export function MessagesSkeleton() {
  return (
    <section className="min-w-0 space-y-4" aria-label="Messages" aria-busy>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>
        <Skeleton className="h-9 w-33 pointer-coarse:h-11" />
      </header>
      <div className={styles.panes}>
        <div className="min-h-0 overflow-hidden lg:border-r">
          <div className="space-y-2 border-b p-3 sm:px-4">
            <div className="flex gap-2">
              <Skeleton className="h-9 flex-1 pointer-coarse:h-11" />
              <Skeleton className="size-9 pointer-coarse:size-11" />
            </div>
            <div className="flex gap-1">
              <Skeleton className="h-8 w-11 pointer-coarse:h-11" />
              <Skeleton className="h-8 w-16 pointer-coarse:h-11" />
            </div>
          </div>
          <ThreadListSkeleton />
        </div>
        <Skeleton className="m-auto hidden size-11 lg:block" />
      </div>
    </section>
  );
}
