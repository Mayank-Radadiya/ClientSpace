"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({ reset }: { reset: () => void }) {
  return (
    <div className="flex min-h-[420px] items-center justify-center p-6">
      <div className="bg-card w-full max-w-md rounded-(--radius-panel) border p-6 text-center shadow-(--shadow-panel)">
        <span className="bg-muted/40 mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border">
          <AlertTriangle className="text-warning h-5 w-5" />
        </span>
        <h2 className="text-lg font-semibold tracking-tight">
          Unable to load files
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          Try loading the project files again.
        </p>
        <Button className="mt-5 h-9" onClick={reset}>
          Try again
        </Button>
      </div>
    </div>
  );
}
