"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function ContactsError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Contact book</h1>
      <Card className="items-center gap-3 p-6 text-center">
        <p role="alert" className="text-sm">
          Could not load contacts.
        </p>
        <Button variant="outline" onClick={reset}>
          Try again
        </Button>
      </Card>
    </div>
  );
}
