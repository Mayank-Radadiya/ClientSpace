"use client";

import { Button } from "@/components/ui/button";
import { PublicShareFrame } from "@/features/share-links/components/PublicShareView";

export default function ShareError({ reset }: { reset: () => void }) {
  return (
    <PublicShareFrame>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          The share couldn’t load
        </h1>
        <p className="text-muted-foreground text-sm leading-6">
          Retry to open the shared project or asset.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="border-control h-11"
        onClick={reset}
      >
        Try again
      </Button>
    </PublicShareFrame>
  );
}
