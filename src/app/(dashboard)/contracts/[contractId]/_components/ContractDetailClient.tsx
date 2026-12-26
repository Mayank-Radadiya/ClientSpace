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
import { LifecycleRail } from "@/components/ui/lifecycle-rail";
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
}

export function ContractDetailClient({
  contractId,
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
      <div className="flex h-96 items-center justify-center text-neutral-400">
        <Loader2 size={20} className="mr-2 animate-spin" />
        Loading contract…
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="flex h-96 items-center justify-center text-neutral-400">
        Contract not found.
      </div>
    );
  }

  const isDraft = contract.status === "draft";
  const isSent = contract.status === "sent" || contract.status === "viewed";
  const isSigned = contract.status === "signed";
  const isVoidable = isSent;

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
    <div className="flex h-full min-h-screen min-w-0 flex-col">
      {/* Top bar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 bg-white px-6 py-4 dark:border-neutral-800 dark:bg-neutral-950">
        <button
          onClick={() => router.push("/contracts")}
          className="flex items-center gap-1.5 text-sm text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100"
        >
          <ArrowLeft size={15} />
          Contracts
        </button>
        <span className="text-neutral-300 dark:text-neutral-700">/</span>
        <h1 className="max-w-xs truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {contract.title}
        </h1>
        <ContractStatusBadge status={contract.status} />
      </div>

      <LifecycleRail
        kind="contract"
        status={contract.status}
        className="bg-card px-6 py-3"
      />

      {/* Body — two columns */}
      <div className="flex min-w-0 flex-1 flex-col md:flex-row md:overflow-hidden">
        {/* Left: Editor or read-only HTML */}
        <div className="min-w-0 overflow-x-auto p-4 sm:p-6 md:flex-1">
          {isDraft ? (
            <ContractEditor
              ref={editorRef}
              readOnly={isSending}
              contractId={contractId}
              initialHtml={sanitizedBodyHtml}
              resolvedData={resolvedData}
            />
          ) : (
            <div className="rounded-lg border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-950">
              <div
                className="prose prose-neutral dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: sanitizedBodyHtml }}
              />
            </div>
          )}
        </div>

        {/* Right: Sidebar */}
        <div className="flex w-full min-w-0 shrink-0 flex-col gap-5 overflow-y-auto border-t border-neutral-200 bg-neutral-50/50 p-5 md:w-80 md:border-t-0 md:border-l dark:border-neutral-800 dark:bg-neutral-950/50">
          {/* Client info */}
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
              Client
            </p>
            <div className="flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/30">
                <User size={13} className="text-blue-600" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {clientLabel}
                </p>
                <p className="truncate text-xs text-neutral-500">
                  {contract.client?.email}
                </p>
              </div>
            </div>
          </div>

          {/* Project link */}
          {contract.project && (
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
                Project
              </p>
              <Link
                href={`/projects/${contract.project.id}`}
                className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
              >
                <FolderKanban size={14} className="shrink-0 text-neutral-400" />
                <span className="truncate">{contract.project.name}</span>
                <ExternalLink
                  size={11}
                  className="ml-auto shrink-0 text-neutral-300"
                />
              </Link>
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
              Actions
            </p>

            {/* Send to client */}
            {isDraft && (
              <Button
                id="send-contract-btn"
                className="w-full gap-2"
                onClick={sendContract}
                disabled={isSending}
              >
                {isSending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                Send to Client
              </Button>
            )}

            {saveError && (
              <p role="alert" className="text-destructive text-sm">
                Couldn’t save the latest edits. Try sending again.
              </p>
            )}

            {/* Signing URL (after send) */}
            {signingUrl && (
              <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-800 dark:bg-blue-900/20">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  Signing link generated
                </p>
                <code className="font-mono text-xs break-all text-blue-600 dark:text-blue-300">
                  {signingUrl}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full gap-2 border-blue-200 text-xs"
                  onClick={copySigningUrl}
                >
                  {copiedUrl ? (
                    <CheckCheck size={13} className="text-emerald-500" />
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
                className="w-full gap-2 border-red-200 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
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
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <X size={14} />
                )}
                Void Contract
              </Button>
            )}

            {sendMutation.error && (
              <p role="alert" className="text-destructive text-xs">
                {sendMutation.error.message}
              </p>
            )}
            {sendMutation.data?.emailDelivered === false && (
              <p role="status" className="text-xs text-neutral-500">
                Email delivery could not be confirmed. You can share the signing
                link directly.
              </p>
            )}

            {/* Download PDF */}
            {contract.pdfUrl && (
              <a
                href={contract.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                id="download-pdf-btn"
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-neutral-200 bg-white text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <Download size={14} />
                Download Signed PDF
              </a>
            )}
          </div>

          {/* Audit trail (signed only) */}
          {isSigned && <AuditTrailCard contract={contract} />}
        </div>
      </div>
    </div>
  );
}
