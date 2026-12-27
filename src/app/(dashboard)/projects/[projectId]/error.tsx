"use client";

import { Button } from "@/components/ui/button";

export default function ProjectError({ reset }: { reset: () => void }) {
  return (
    <div
      role="alert"
      className="bg-card m-4 space-y-3 rounded-(--radius-panel) border p-5 shadow-(--shadow-panel) sm:m-6"
    >
      <h2 className="font-semibold">Could not load the project</h2>
      <Button variant="outline" onClick={reset}>
        Retry
      </Button>
    </div>
  );
}
