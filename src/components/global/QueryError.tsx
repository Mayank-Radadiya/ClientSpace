import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function QueryError({
  message,
  onRetry,
  isRetrying,
  className,
}: {
  message: string;
  onRetry: () => void;
  isRetrying: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <p role="alert" className="text-sm">
        {message}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        disabled={isRetrying}
      >
        {isRetrying ? "Retrying…" : "Try again"}
      </Button>
    </div>
  );
}
