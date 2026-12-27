import { Skeleton } from "@/components/ui/skeleton";

export default function ContactsLoading() {
  return (
    <div
      className="mx-auto max-w-7xl space-y-4"
      role="status"
      aria-label="Loading contacts"
    >
      <div className="flex flex-wrap justify-between gap-3" aria-hidden="true">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-5 w-60" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <Skeleton className="h-32 rounded-(--radius-panel) sm:h-28" />
      <div
        className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3"
        aria-hidden="true"
      >
        {[1, 2, 3].map((id) => (
          <Skeleton key={id} className="h-40 rounded-(--radius-panel)" />
        ))}
      </div>
    </div>
  );
}
