"use client";

import { Button } from "@/components/ui/button";

export default function ReportsError() {
  return (
    <div className="bg-card mx-auto my-8 max-w-md space-y-4 rounded-xl border p-6 shadow-(--shadow-panel)">
      <h2 role="alert" className="text-lg font-semibold">
        Unable to load reports
      </h2>
      <Button
        type="button"
        variant="outline"
        onClick={() => window.location.reload()}
      >
        Try again
      </Button>
    </div>
  );
}
