"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { invalidateInvoiceQueries } from "../lib/invalidate-invoice-queries";

export function useDuplicateInvoice() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const { mutateAsync } = trpc.invoices.duplicateInvoice.useMutation();
  const inFlight = useRef(new Set<string>());
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  async function duplicate(invoiceId: string) {
    // The row and card can both be mounted, and a second click can beat a render.
    if (inFlight.current.has(invoiceId)) return;
    inFlight.current.add(invoiceId);
    setPendingIds(new Set(inFlight.current));

    let copy: { id: string };
    try {
      copy = await mutateAsync({ id: invoiceId });
    } catch (error) {
      inFlight.current.delete(invoiceId);
      setPendingIds(new Set(inFlight.current));
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Could not duplicate the invoice. Please try again.",
      );
      return;
    }

    // Keep the source locked while the copied draft editor loads.
    void invalidateInvoiceQueries(utils);
    toast.success("Draft invoice created.");
    router.push(`/invoices/${copy.id}/edit`);
  }

  return { duplicate, pendingIds };
}
