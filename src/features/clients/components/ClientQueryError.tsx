import { Button } from "@/components/ui/button";

export function ClientQueryError({
  message,
  retry,
  retrying,
}: {
  message: string;
  retry: () => void;
  retrying: boolean;
}) {
  return (
    <div className="border-border bg-card rounded-xl border p-6 text-center">
      <p className="text-foreground text-sm font-medium" role="alert">
        {message}
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-3 pointer-coarse:min-h-11"
        onClick={retry}
        disabled={retrying}
      >
        {retrying ? "Retrying…" : "Try again"}
      </Button>
    </div>
  );
}
