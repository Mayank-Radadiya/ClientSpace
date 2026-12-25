"use client";

import {
  CheckCircle2,
  XCircle,
  Download,
  Shield,
  FileText,
  Eye,
} from "lucide-react";
import type { SignatureIntegrity } from "@/lib/contracts/signing-hash";
import { cn } from "@/lib/utils";

interface AuditTrailCardProps {
  contract: {
    id: string;
    title: string;
    status: string;
    signerName: string | null;
    signerEmail: string | null;
    signatureImageUrl: string | null;
    signatureHash: string | null;
    signatureIntegrity: SignatureIntegrity;
    signerIp: string | null;
    signerUserAgent: string | null;
    signedAt: Date | null;
    viewedAt: Date | null;
    createdAt: Date;
    pdfUrl: string | null;
    sentAt?: Date | null; // updatedAt when status changed to sent
  };
}

function formatDateTime(date: Date | null | string | undefined): string {
  if (!date) return "—";
  return new Date(date).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function AuditTrailCard({ contract }: AuditTrailCardProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-neutral-200 bg-neutral-50 px-5 py-4 dark:border-neutral-800 dark:bg-neutral-900">
        <Shield size={16} className="text-emerald-500" />
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Audit Trail
        </h3>
        <span className="ml-auto text-xs text-neutral-400">
          Integrity proof — not a legal signature
        </span>
      </div>

      {/* Timeline */}
      <div className="space-y-4 p-5">
        <TimelineRow
          icon={<FileText size={14} />}
          label="Contract created"
          time={formatDateTime(contract.createdAt)}
          color="neutral"
        />
        {contract.viewedAt && (
          <TimelineRow
            icon={<Eye size={14} />}
            label="First viewed by client"
            time={formatDateTime(contract.viewedAt)}
            color="amber"
          />
        )}
        {contract.signedAt && (
          <TimelineRow
            icon={<CheckCircle2 size={14} />}
            label={`Signed by ${contract.signerName ?? "client"}`}
            time={formatDateTime(contract.signedAt)}
            color="emerald"
          />
        )}
      </div>

      {/* Signer details */}
      {contract.signedAt && (
        <div className="space-y-3 px-5 pb-5">
          <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            <DetailRow label="Signer name" value={contract.signerName ?? "—"} />
            <DetailRow
              label="Signer email"
              value={contract.signerEmail ?? "—"}
            />
            <DetailRow
              label="Signed at"
              value={formatDateTime(contract.signedAt)}
            />
            {/* signerIp: agency-only, never shown to client */}
            <DetailRow
              label="IP address hash"
              value={contract.signerIp ?? "—"}
              mono
            />
          </div>

          {/* Signature image */}
          {contract.signatureImageUrl && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-neutral-500">Signature</p>
              <div className="inline-block rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={contract.signatureImageUrl}
                  alt="Client signature"
                  className="max-h-[80px] object-contain"
                />
              </div>
            </div>
          )}

          {/* Hash integrity */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-500">
              Signature hash (SHA-256)
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-hidden rounded bg-neutral-100 px-2 py-1.5 font-mono text-xs text-ellipsis whitespace-nowrap text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                {contract.signatureHash ?? "—"}
              </code>
            </div>

            {contract.signatureIntegrity === "verified" && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={13} />
                Signature hash verified
              </div>
            )}
            {contract.signatureIntegrity === "tampered" && (
              <div className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
                <XCircle size={13} />
                Integrity check failed
              </div>
            )}
            {contract.signatureIntegrity === "legacy_unverifiable" && (
              <p className="text-xs text-neutral-500">
                Legacy record — document snapshot not stored
              </p>
            )}
          </div>

          {/* Download PDF */}
          {contract.pdfUrl && (
            <a
              href={contract.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              id="download-signed-pdf-btn"
              className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-md border border-neutral-200 bg-white text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <Download size={13} />
              Download Signed PDF
            </a>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function TimelineRow({
  icon,
  label,
  time,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  time: string;
  color: "neutral" | "amber" | "emerald" | "blue";
}) {
  const colorMap = {
    neutral:
      "bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400",
    amber:
      "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400",
    emerald:
      "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400",
    blue: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400",
  };
  return (
    <div className="flex items-start gap-3">
      <div
        className={cn("mt-0.5 shrink-0 rounded-full p-1.5", colorMap[color])}
      >
        {icon}
      </div>
      <div>
        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
          {label}
        </p>
        <p className="mt-0.5 text-xs text-neutral-400">{time}</p>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2.5">
      <span className="shrink-0 text-xs text-neutral-500">{label}</span>
      <span
        className={cn(
          "text-right text-xs text-neutral-900 dark:text-neutral-100",
          mono && "font-mono",
        )}
      >
        {value}
      </span>
    </div>
  );
}
