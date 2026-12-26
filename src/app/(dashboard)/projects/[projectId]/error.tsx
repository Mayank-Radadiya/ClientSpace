"use client";

import { Button } from "@/components/ui/button";

export default function ProjectError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="m-6 space-y-3 rounded-xl border p-5">
      <h2 className="font-semibold">Could not load the project</h2>
      <Button variant="outline" onClick={reset}>
        Retry
      </Button>
    </div>
  );
}
