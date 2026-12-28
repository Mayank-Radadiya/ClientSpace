"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Send,
} from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { TableCell, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getInvoicePdfState } from "../lib/invoice-pdf-state";
import {
  formatListAmount,
  formatListDate,
  invoiceClientName,
  InvoiceListStatus,
  InvoiceProjectLink,
  normalizeStatus,
  type InvoiceListDisplayData,
} from "./InvoiceListDisplay";
import { updateInvoiceStatus } from "../server/actions";
import { InvoiceRowMenu } from "./InvoiceRowMenu";

interface InvoiceRowProps {
  invoice: InvoiceListDisplayData & { pdfStatus: string | null };
  canManage: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
  isDuplicatePending: boolean;
  isSelected?: boolean;
  onSelectChange?: (selected: boolean) => void;
  onStatusUpdate?: () => void;
  onClickRow?: () => void;
}

function PdfStatusBadge({
  state,
}: {
  state: ReturnType<typeof getInvoicePdfState>;
}) {
  if (state === "preparing") {
    return (
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className="text-muted-foreground inline-flex size-5 items-center justify-center"
              aria-label="PDF being prepared"
            >
              <Loader2 className="size-3 motion-safe:animate-spin" />
            </span>
          </TooltipTrigger>
          <TooltipContent>PDF being prepared…</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  if (state === "failed") {
    return (
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className="text-danger inline-flex size-5 items-center justify-center"
              aria-label="PDF generation failed"
            >
              <AlertTriangle className="size-3" />
            </span>
          </TooltipTrigger>
          <TooltipContent>PDF generation failed — use Retry PDF</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return null;
}

export function InvoiceRow({
  invoice,
  canManage,
  onDuplicate,
  onDelete,
  isDuplicatePending,
  isSelected,
  onSelectChange,
  onStatusUpdate,
  onClickRow,
}: InvoiceRowProps) {
  const [isActionPending, startActionTransition] = useTransition();
  const [copied, setCopied] = useState(false);

  const status = normalizeStatus(invoice.status);
  const invoiceCode = `INV-${invoice.number}`;
  const primaryAction =
    status === "draft"
      ? {
          label: "Mark as sent",
          next: "sent" as const,
          icon: Send,
        }
      : status === "sent" || status === "overdue"
        ? {
            label: "Mark paid",
            next: "paid" as const,
            icon: CheckCircle2,
          }
        : {
            label: "View",
            next: null,
            icon: Eye,
          };

  const runStatusAction = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!primaryAction.next) {
      window.open(
        `/api/invoices/${invoice.id}/pdf`,
        "_blank",
        "noopener,noreferrer",
      );
      return;
    }

    startActionTransition(async () => {
      const result = await updateInvoiceStatus({
        invoiceId: invoice.id,
        status: primaryAction.next,
      });

      if (result.success) {
        toast.success(`${invoiceCode} updated.`);
        onStatusUpdate?.();
      } else {
        toast.error(result.error ?? "Failed to update invoice.");
      }
    });
  };

  const copyInvoiceNumber = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(invoiceCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Could not copy invoice number.");
    }
  };

  const pdfState = getInvoicePdfState(status, invoice.pdfStatus);

  return (
    <TableRow
      onClick={onClickRow}
      className="group cursor-pointer"
      data-state={isSelected ? "selected" : undefined}
    >
      {onSelectChange && (
        <TableCell
          className="pl-4 pointer-coarse:min-w-11 pointer-coarse:pl-3.5"
          onClick={(event) => event.stopPropagation()}
        >
          <Checkbox
            checked={isSelected}
            onCheckedChange={onSelectChange}
            aria-label={`Select invoice ${invoiceCode}`}
          />
        </TableCell>
      )}
      <TableCell className="whitespace-normal">
        <div className="flex items-center gap-1">
          <Button
            variant="link"
            className="text-foreground h-auto p-0 font-mono text-sm font-medium tabular-nums pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            onClick={(event) => {
              event.stopPropagation();
              onClickRow?.();
            }}
            aria-label={`Preview invoice ${invoiceCode}`}
          >
            #{invoice.number}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={copyInvoiceNumber}
            className="text-muted-foreground pointer-coarse:size-11"
            aria-label={`Copy ${invoiceCode}`}
            title={copied ? "Copied" : "Copy invoice number"}
          >
            <Copy className="size-3" />
          </Button>
        </div>
        <div className="mt-0.5 xl:hidden">
          <p className="font-medium wrap-anywhere">
            {invoiceClientName(invoice)}
          </p>
          <InvoiceProjectLink
            id={invoice.projectId}
            name={invoice.projectName}
          />
        </div>
      </TableCell>
      <TableCell className="hidden whitespace-normal xl:table-cell">
        <p className="font-medium wrap-anywhere">
          {invoiceClientName(invoice)}
        </p>
        <InvoiceProjectLink id={invoice.projectId} name={invoice.projectName} />
      </TableCell>
      <TableCell className="text-muted-foreground hidden text-xs xl:table-cell">
        {formatListDate(invoice.issuedDate)}
      </TableCell>
      <TableCell className="text-muted-foreground text-xs pointer-coarse:whitespace-normal">
        {formatListDate(invoice.dueDate)}
        <span className="mt-0.5 block xl:hidden">
          Issued {formatListDate(invoice.issuedDate)}
        </span>
      </TableCell>
      <TableCell className="hidden xl:table-cell">
        <div className="flex items-center gap-0.5">
          <InvoiceListStatus status={status} />
          <PdfStatusBadge state={pdfState} />
        </div>
      </TableCell>
      <TableCell className="text-right font-medium tabular-nums">
        {formatListAmount(invoice.amountCents, invoice.currency)}
        <div className="mt-1 flex items-center justify-end gap-0.5 xl:hidden">
          <InvoiceListStatus status={status} />
          <PdfStatusBadge state={pdfState} />
        </div>
      </TableCell>
      <TableCell
        className="pr-3 pointer-coarse:px-1"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-end gap-0.5">
          {(primaryAction.next ? canManage : pdfState === "ready") && (
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={runStatusAction}
              disabled={isActionPending}
              className="text-muted-foreground pointer-coarse:size-11"
              title={primaryAction.label}
              aria-label={`${primaryAction.label} ${invoiceCode}`}
            >
              {isActionPending ? (
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" />
              ) : (
                <primaryAction.icon className="h-3.5 w-3.5 shrink-0" />
              )}
            </Button>
          )}

          {canManage && (
            <InvoiceRowMenu
              invoice={invoice}
              pdfState={pdfState}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
              isDuplicatePending={isDuplicatePending}
              onStatusUpdate={onStatusUpdate}
            />
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
