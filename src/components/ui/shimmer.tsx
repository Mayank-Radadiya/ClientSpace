import { Skeleton } from "./skeleton";

// Keep the legacy loading API while sharing the static placeholder.
export function Shimmer({ className }: { className?: string }) {
  return <Skeleton className={className} />;
}
