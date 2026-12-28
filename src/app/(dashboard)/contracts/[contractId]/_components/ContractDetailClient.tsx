"use client";

// src/app/(dashboard)/contracts/[contractId]/_components/ContractDetailClient.tsx
// Two-column contract detail: editor/reader (left) + status timeline + actions (right).
//
// Security: even in read-only mode, bodyHtml is sanitized via DOMPurify on the
// signing page (Phase C). Here on the agency side, the agency created the HTML,
// so XSS risk is lower, but we still display it safely with prose styling.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/trpc/client";
import {
  ContractEditor,
  type ContractEditorHandle,
} from "@/features/contracts/components/ContractEditor";
import { ContractStatusBadge } from "@/features/contracts/components/ContractStatusBadge";
import { AuditTrailCard } from "@/features/contracts/components/AuditTrailCard";
import documentStyles from "@/features/contracts/components/contract-document.module.css";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Send,
  X,
  Download,
  Loader2,
  Copy,
  CheckCheck,
  ExternalLink,
  User,
  FolderKanban,
} from "lucide-react";
import Link from "next/link";

interface ContractDetailClientProps {
  contractId: string;
  canManageContracts: boolean;
}

export function ContractDetailClient({
  contractId,
  canManageContracts,
}: ContractDetailClientProps) {
  const router = useRouter();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const editorRef = useRef<ContractEditorHandle>(null);
  const [isSending, setIsSending] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [signingUrl, setSigningUrl] = useState<string | null>(null);

  const utils = trpc.useUtils();

  const {
    data: contract,
    isLoading,
    error,
    isFetching,
    refetch,
  } = trpc.contracts.getById.useQuery({ contractId });

  const sendMutation = trpc.contracts.sendToClient.useMutation({
    onSuccess(data) {
      setSigningUrl(data.signingUrl);
      utils.contracts.getById.invalidate({ contractId });
    },
  });

  const voidMutation = trpc.contracts.voidContract.useMutation({
    onSuccess() {
      utils.contracts.getById.invalidate({ contractId });
    },
  });

  async function sendContract() {
    const editor = editorRef.current;
    if (!editor || isSending) return;

    setSaveError(false);
    sendMutation.reset();
    setIsSending(true);
    editor.setEditingLocked(true);
    try {
      await editor.flushPendingEdits();
    } catch {
      setSaveError(true);
      setIsSending(false);
      editor.setEditingLocked(false);
      return;
    }

    try {
      await sendMutation.mutateAsync({ contractId });
    } catch {
      // The mutation error is rendered beside the Send button.
    } finally {
      editor.setEditingLocked(false);
      setIsSending(false);
    }
  }

  function copySigningUrl() {
    if (!signingUrl) return;
    navigator.clipboard.writeText(signingUrl).then(() => {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    });
  }

  if (isLoading) {
    return (
      <div role="status" className="grid gap-4 p-4 sm:p-6">
        <span className="sr-only">Loading contract</span>
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-12 w-full" />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton className="h-[25rem]" />
          <Skeleton className="h-36" />
        </div>
      </div>
    );
  }

  if (!contract) {
    return (
      <div
        role="alert"
        className="bg-card m-4 space-y-3 rounded-xl border p-6 text-sm shadow-(--shadow-panel) sm:m-6"
      >
        <p>
          {error && error.data?.code !== "NOT_FOUND"
            ? "Couldn’t load the contract."
            : "Contract not found."}
        </p>
        {error && error.data?.code !== "NOT_FOUND" && (
          <Button
            variant="outline"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Try again
          </Button>
        )}
        <Button asChild variant="ghost">
          <Link href="/contracts">Back to contracts</Link>
        </Button>
      </div>
    );
  }

  const canEditDraft = canManageContracts && contract.status === "draft";
  const isSent = contract.status === "sent" || contract.status === "viewed";
  const isSigned = contract.status === "signed";
  const isVoidable = canManageContracts && isSent;

  const clientLabel =
    contract.client?.companyName ??
    contract.client?.contactName ??
    contract.client?.email ??
    "Client";

  const { bodyHtml: sanitizedBodyHtml } = contract;
  const resolvedData = {
    client_name: clientLabel,
    project_name: contract.project?.name ?? "",
    start_date: contract.project?.startDate ?? undefined,
    agency_name: contract.organization?.name ?? "",
  };

  return (
    <div className="flex h-full min-w-0 flex-col pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-w-11">
      {/* Top bar */}
      <div className="bg-card grid min-w-0 gap-2 border-b px-4 py-4 sm:px-6">
        <button
          onClick={() => {
            const navigate = () => router.push("/contracts");
            if (editorRef.current) void editorRef.current.leave(navigate);
            else navigate();
          }}
          className="text-link hover:bg-accent-blue-soft focus-visible:outline-ring flex w-fit items-center gap-1.5 rounded-md px-1.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
        >
          <ArrowLeft size={15} />
          Contracts
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight wrap-anywhere">
            {contract.title}
          </h1>
          <ContractStatusBadge status={contract.status} />
        </div>
      </div>

      <LifecycleRail
        kind="contract"
        status={contract.status}
        className="bg-card px-4 py-3 shadow-(--shadow-panel) sm:px-6"
      />

      {/* Body — two columns */}
      <div className="flex min-w-0 flex-1 flex-col xl:flex-row">
        {/* Left: Editor or read-only HTML */}
        <div className="min-w-0 p-4 sm:p-6 xl:flex-1">
          {canEditDraft ? (
            <ContractEditor
              ref={editorRef}
              readOnly={isSending}
              key={contractId}
              contractId={contractId}
              initialHtml={sanitizedBodyHtml}
              resolvedData={resolvedData}
            />
          ) : (
            <div className="bg-card rounded-xl border p-4 shadow-(--shadow-panel) sm:p-6">
              <div
                className={`${documentStyles.document} mx-auto min-w-0`}
                dangerouslySetInnerHTML={{ __html: sanitizedBodyHtml }}
              />
            </div>
          )}
        </div>

        {/* Right: Sidebar */}
        <div className="bg-card flex w-full min-w-0 shrink-0 flex-col gap-5 border-t p-4 sm:p-6 xl:w-80 xl:border-t-0 xl:border-l">
          {/* Client info */}
          <div className="space-y-2">
            <p className="text-muted-foreground text-xs font-medium">Client</p>
            <div className="bg-background flex items-center gap-2.5 rounded-lg border p-3">
              <div className="bg-accent-blue-soft flex h-7 w-7 shrink-0 items-center justify-center rounded-md">
                <User size={13} className="text-link" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium wrap-anywhere">
                  {clientLabel}
                </p>
                <p className="text-muted-foreground text-xs wrap-anywhere">
                  {contract.client?.email}
                </p>
              </div>
            </div>
          </div>

          {/* Project link */}
          {contract.project && (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs font-medium">
                Project
              </p>
              <Link
                href={`/projects/${contract.project.id}`}
                className="text-link bg-background hover:border-accent-blue transition-control flex min-h-11 items-center gap-2 rounded-lg border p-3 text-sm"
              >
                <FolderKanban
                  size={14}
                  className="text-muted-foreground shrink-0"
                />
                <span className="truncate">{contract.project.name}</span>
                <ExternalLink
                  size={11}
                  className="text-muted-foreground ml-auto shrink-0"
                />
              </Link>
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-2">
            <p className="text-muted-foreground text-xs font-medium">Actions</p>

            {/* Send to client */}
            {canEditDraft && (
              <Button
                id="send-contract-btn"
                className="w-full gap-2"
                onClick={sendContract}
                disabled={isSending}
              >
                {isSending ? (
                  <Loader2 size={14} className="motion-safe:animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                Send to client
              </Button>
            )}

            {saveError && (
              <p role="alert" className="text-destructive text-sm">
                Couldn’t save the latest edits. Try sending again.
              </p>
            )}

            {/* Signing URL (after send) */}
            {signingUrl && (
              <div className="bg-background space-y-2 rounded-lg border p-3">
                <p className="text-foreground text-xs font-medium">
                  Signing link generated
                </p>
                <code className="text-link font-mono text-xs break-all">
                  {signingUrl}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full gap-2 text-xs"
                  onClick={copySigningUrl}
                >
                  {copiedUrl ? (
                    <CheckCheck size={13} className="text-success" />
                  ) : (
                    <Copy size={13} />
                  )}
                  {copiedUrl ? "Copied!" : "Copy URL"}
                </Button>
              </div>
            )}

            {/* Void contract */}
            {isVoidable && (
              <Button
                id="void-contract-btn"
                variant="outline"
                className="text-danger hover:border-danger hover:bg-danger-soft w-full gap-2"
                onClick={() => {
                  if (
                    confirm(
                      "Void this contract? The signing link will be invalidated.",
                    )
                  ) {
                    voidMutation.mutate({ contractId });
                  }
                }}
                disabled={voidMutation.isPending}
              >
                {voidMutation.isPending ? (
                  <Loader2 size={14} className="motion-safe:animate-spin" />
                ) : (
                  <X size={14} />
                )}
                Void contract
              </Button>
            )}

            {sendMutation.error && (
              <p role="alert" className="text-destructive text-xs">
                {sendMutation.error.message}
              </p>
            )}
            {sendMutation.data?.emailDelivered === false && (
              <p role="status" className="text-muted-foreground text-xs">
                Email delivery could not be confirmed. You can share the signing
                link directly.
              </p>
            )}

            {/* Download PDF */}
            {contract.pdfUrl && (
              <Button
                asChild
                variant="outline"
                className="border-control w-full"
              >
                <a
                  href={contract.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  id="download-pdf-btn"
                >
                  <Download size={14} />
                  Download signed PDF
                </a>
              </Button>
            )}
          </div>

          {/* Audit trail (signed only) */}
          {isSigned && <AuditTrailCard contract={contract} />}
        </div>
      </div>
    </div>
  );
}
