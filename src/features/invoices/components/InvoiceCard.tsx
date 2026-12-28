"use client";

import Link from "next/link";
import { CopyPlus, FileDownIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { trpc } from "@/trpc/client";
import { getInvoicePdfState } from "../lib/invoice-pdf-state";
import { InvoiceStatusButton } from "./InvoiceStatusButton";
import {
  formatListAmount,
  formatListDate,
  invoiceClientName,
  InvoiceListStatus,
  InvoiceProjectLink,
  normalizeStatus,
  type InvoiceListDisplayData,
} from "./InvoiceListDisplay";

interface InvoiceCardProps {
  invoice: InvoiceListDisplayData & { pdfStatus: string | null };
  canManage: boolean;
  onDuplicate: () => void;
  isDuplicatePending: boolean;
  onStatusUpdate?: () => void;
}

export function InvoiceCard({
  invoice,
  canManage,
  onDuplicate,
  isDuplicatePending,
  onStatusUpdate,
}: InvoiceCardProps) {
  const status = normalizeStatus(invoice.status);
  const pdfState = getInvoicePdfState(status, invoice.pdfStatus);
  const retry = trpc.invoices.regeneratePdf.useMutation({
    onSuccess: () => onStatusUpdate?.(),
    onError: (error) => toast.error(error.message),
  });
  const issued = status === "sent" || status === "paid" || status === "overdue";

  return (
    <Card className="min-w-0">
      <div className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <Link
              href={`/invoices/${invoice.id}`}
              className="font-mono text-sm font-semibold tabular-nums hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
            >
              #{invoice.number}
            </Link>
            <p className="mt-1 text-sm font-medium wrap-anywhere">
              {invoiceClientName(invoice)}
            </p>
            <InvoiceProjectLink
              id={invoice.projectId}
              name={invoice.projectName}
            />
          </div>
          <InvoiceListStatus status={status} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <dl className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
            <div>
              <dt>Issued</dt>
              <dd className="mt-0.5">{formatListDate(invoice.issuedDate)}</dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd className="mt-0.5">{formatListDate(invoice.dueDate)}</dd>
            </div>
          </dl>
          <p className="ml-auto text-right text-sm font-semibold wrap-anywhere tabular-nums">
            {formatListAmount(invoice.amountCents, invoice.currency)}
          </p>
        </div>
      </div>
      {(issued || canManage) && (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 border-t px-4 py-2">
          {pdfState === "preparing" && (
            <span role="status" className="text-muted-foreground text-sm">
              Preparing PDF…
            </span>
          )}
          {pdfState === "failed" && (
            <>
              <span className="text-danger text-sm">PDF failed</span>
              {canManage && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={retry.isPending}
                  onClick={() => retry.mutate({ id: invoice.id })}
                >
                  Retry PDF
                </Button>
              )}
            </>
          )}
          {pdfState === "ready" && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-11"
              asChild
            >
              <Link
                href={`/api/invoices/${invoice.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Download PDF for INV-${invoice.number}`}
              >
                <FileDownIcon aria-hidden="true" />
              </Link>
            </Button>
          )}
          {canManage && (
            <>
              <InvoiceStatusButton
                invoice={{
                  id: invoice.id,
                  status: issued ? status : "draft",
                  number: invoice.number,
                }}
                onSuccess={onStatusUpdate}
                variant="outline"
                size="sm"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onDuplicate}
                disabled={isDuplicatePending}
                className="pointer-coarse:min-h-11"
              >
                <CopyPlus aria-hidden="true" />
                {isDuplicatePending ? "Duplicating…" : "Duplicate invoice"}
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
