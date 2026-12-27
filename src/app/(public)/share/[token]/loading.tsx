import { Skeleton } from "@/components/ui/skeleton";
import { PublicShareFrame } from "@/features/share-links/components/PublicShareView";

export default function ShareLoading() {
  return (
    <PublicShareFrame>
      <div
        role="status"
        aria-label="Loading share"
        className="space-y-4 [&>*]:motion-reduce:animate-none"
      >
        <Skeleton className="size-10" />
        <Skeleton className="h-6 w-3/5" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </PublicShareFrame>
  );
}
