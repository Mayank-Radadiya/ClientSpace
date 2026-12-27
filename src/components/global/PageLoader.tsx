import { Loader2 } from "lucide-react";

export function PageLoader({ message = "Loading…" }: { message?: string }) {
  return (
    <div
      role="status"
      className="text-muted-foreground flex size-full items-center justify-center gap-2 text-sm"
    >
      <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
      {message}
    </div>
  );
}
