"use client";

import {
  CopyPlus,
  FileDownIcon,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { trpc } from "@/trpc/client";
import type { getInvoicePdfState } from "../lib/invoice-pdf-state";
import { deleteInvoices } from "../server/actions";

export function InvoiceRowMenu({
  invoice,
  pdfState,
  onDuplicate,
  isDuplicatePending,
  onStatusUpdate,
}: {
  invoice: { id: string; number: number };
  pdfState: ReturnType<typeof getInvoicePdfState>;
  onDuplicate: () => void;
  isDuplicatePending: boolean;
  onStatusUpdate?: () => void;
}) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();
  const invoiceCode = `INV-${invoice.number}`;
  const regeneratePdfMutation = trpc.invoices.regeneratePdf.useMutation({
    onSuccess: () => {
      toast.success("PDF regeneration queued — this takes a few seconds.");
      onStatusUpdate?.();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to queue PDF regeneration.");
    },
  });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground pointer-coarse:size-11"
          aria-label={`Open actions for ${invoiceCode}`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem
          onClick={(e) => {
            e.stopPropagation();
            router.push(`/invoices/${invoice.id}/edit`);
          }}
        >
          <Pencil className="mr-2 h-4 w-4" />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isDuplicatePending} onSelect={onDuplicate}>
          <CopyPlus className="mr-2 h-4 w-4" />
          {isDuplicatePending ? "Duplicating…" : "Duplicate invoice"}
        </DropdownMenuItem>
        {pdfState !== "hidden" && pdfState !== "unavailable" && (
          <DropdownMenuItem asChild>
            {pdfState === "ready" ? (
              <a
                href={`/api/invoices/${invoice.id}/pdf`}
                download={`INV-${invoice.number}.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                id={`download-pdf-${invoice.id}`}
              >
                <FileDownIcon className="mr-2 h-4 w-4" />
                Download PDF
              </a>
            ) : pdfState === "failed" ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  regeneratePdfMutation.mutate({ id: invoice.id });
                }}
                disabled={regeneratePdfMutation.isPending}
                className="focus-visible:outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:opacity-50"
                id={`retry-pdf-${invoice.id}`}
              >
                {regeneratePdfMutation.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />
                ) : (
                  <RefreshCw className="mr-2 h-4 w-4" />
                )}
                Retry PDF
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="focus-visible:outline-ring cursor-not-allowed opacity-50 focus-visible:outline-2 focus-visible:-outline-offset-2"
                id={`pdf-pending-${invoice.id}`}
              >
                <Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />
                Preparing PDF…
              </button>
            )}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={isDeleting}
          onClick={(e) => {
            e.preventDefault();
            startDeleteTransition(async () => {
              const result = await deleteInvoices([invoice.id]);
              if (result.success) {
                toast.success(`${invoiceCode} deleted.`);
                onStatusUpdate?.();
              } else {
                toast.error(result.error ?? "Failed to delete.");
              }
            });
          }}
        >
          {isDeleting ? (
            <Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />
          ) : (
            <Trash2 className="mr-2 h-4 w-4" />
          )}
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
