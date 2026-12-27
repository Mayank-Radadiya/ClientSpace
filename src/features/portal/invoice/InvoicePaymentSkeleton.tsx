// src/features/portal/invoice/InvoicePaymentSkeleton.tsx
// Skeleton loading state for the invoice payment page.
// Used as the Suspense fallback to avoid layout shift.

import { Skeleton } from "@/components/ui/skeleton";

export function InvoicePaymentSkeleton() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading invoice</span>
      <Skeleton className="h-4 w-28" />

      <div className="border-border flex items-start justify-between gap-4 border-b pb-5">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>

      <Skeleton className="h-14 w-full rounded-xl" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="bg-card border-border space-y-4 rounded-xl border p-6 lg:col-span-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="border-border divide-border divide-y border-t">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between py-3.5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
          <div className="border-border flex items-center justify-between border-t pt-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-7 w-28" />
          </div>
        </div>

        <div className="bg-card border-border space-y-4 rounded-xl border p-6 lg:col-span-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="mx-auto h-3.5 w-32" />
        </div>
      </div>
    </div>
  );
}
