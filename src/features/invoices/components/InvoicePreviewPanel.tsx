"use client";

import { Loader2 } from "lucide-react";
import { formatCents, type Currency } from "../schemas";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetPanel,
} from "@/components/ui/sheet";
import { trpc } from "@/trpc/client";

interface InvoicePreviewPanelProps {
  invoiceId: string | null;
  onClose: () => void;
}

export function InvoicePreviewPanel({
  invoiceId,
  onClose,
}: InvoicePreviewPanelProps) {
  const { data: invoice, isLoading } = trpc.invoice.getById.useQuery(
    { id: invoiceId || "" },
    { enabled: !!invoiceId, staleTime: 15_000 },
  );

  return (
    <Sheet open={!!invoiceId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader className="border-b pr-14">
          <SheetTitle>Invoice Preview</SheetTitle>
        </SheetHeader>
        <SheetPanel>
          {isLoading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="text-muted-foreground size-8 motion-safe:animate-spin" />
            </div>
          ) : invoice ? (
            <div className="space-y-6 pt-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <div className="text-muted-foreground text-xs font-medium">
                    Invoice
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold wrap-anywhere">
                    INV-{invoice.number}
                  </div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-muted-foreground text-xs font-medium">
                    Amount
                  </div>
                  <div className="mt-1 text-xl font-semibold wrap-anywhere tabular-nums">
                    {formatCents(
                      invoice.amountCents,
                      invoice.currency as Currency,
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-card rounded-xl border p-4">
                <div className="text-muted-foreground mb-2 text-xs font-medium">
                  Client Info
                </div>
                <div className="text-sm font-medium wrap-anywhere">
                  {invoice.client?.companyName ||
                    invoice.client?.contactName ||
                    "Unknown Client"}
                </div>
                <div className="text-muted-foreground mt-1 text-sm wrap-anywhere">
                  {invoice.client?.email || "No Email Provided"}
                </div>
              </div>

              <div>
                <div className="text-muted-foreground mb-2 text-xs font-medium">
                  Line Items
                </div>
                <div>
                  {invoice.lineItems.length === 0 ? (
                    <div className="text-muted-foreground text-sm">
                      No line items.
                    </div>
                  ) : (
                    invoice.lineItems.map((item) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-baseline gap-3 border-b py-3 last:border-0 last:pb-0"
                      >
                        <div>
                          <div className="text-sm font-medium wrap-anywhere">
                            {item.description}
                          </div>
                          <div className="text-muted-foreground mt-1 text-xs wrap-anywhere tabular-nums">
                            Qty: {item.quantity} ×{" "}
                            {formatCents(
                              item.unitPriceCents,
                              invoice.currency as Currency,
                            )}
                          </div>
                        </div>
                        <div className="text-right text-sm font-medium wrap-anywhere tabular-nums">
                          {formatCents(
                            Number(item.quantity) * item.unitPriceCents,
                            invoice.currency as Currency,
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-muted-foreground mt-10 text-center text-sm">
              Invoice not found.
            </div>
          )}
        </SheetPanel>
      </SheetContent>
    </Sheet>
  );
}
