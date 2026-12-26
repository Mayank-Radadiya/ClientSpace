import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" className="w-full max-w-4xl space-y-5">
      <span className="sr-only">Loading milestone timeline</span>
      <Skeleton className="h-4 w-20 motion-reduce:animate-none" />
      <Skeleton className="h-8 w-48 motion-reduce:animate-none" />
      <div className="bg-card space-y-5 rounded-xl border p-4 sm:p-6">
        <Skeleton className="h-5 w-36 motion-reduce:animate-none" />
        <Skeleton className="h-10 w-2/3 motion-reduce:animate-none" />
        <Skeleton className="h-10 w-1/2 motion-reduce:animate-none" />
        <Skeleton className="h-10 w-3/5 motion-reduce:animate-none" />
      </div>
    </div>
  );
}
