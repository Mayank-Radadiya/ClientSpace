import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading invoice"
      className="mx-auto w-full max-w-4xl min-w-0 space-y-4 sm:space-y-6"
    >
      <Skeleton className="h-5 w-28 motion-reduce:animate-none" />
      <div className="bg-card space-y-4 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel) sm:p-6">
        <Skeleton className="h-8 w-40 motion-reduce:animate-none" />
        <Skeleton className="h-5 w-28 motion-reduce:animate-none" />
        <Skeleton className="h-24 w-full motion-reduce:animate-none sm:h-16" />
        <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((field) => (
            <Skeleton
              key={field}
              className="h-11 w-full motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
      <div className="bg-card space-y-4 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel) sm:p-6">
        <Skeleton className="h-6 w-24 motion-reduce:animate-none" />
        <Skeleton className="h-32 w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}
