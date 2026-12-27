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
    <div className="bg-card min-w-0 overflow-hidden rounded-xl border shadow-(--shadow-panel)">
      {/* Header */}
      <div className="bg-muted/50 space-y-1 border-b px-4 py-3">
        <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
          <Shield aria-hidden="true" className="text-success size-4 shrink-0" />
          Audit trail
        </h3>
        <p className="text-muted-foreground text-xs">
          Integrity proof — not a legal signature
        </p>
      </div>

      {/* Timeline */}
      <div className="space-y-4 p-4">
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
        <div className="space-y-3 px-4 pb-4">
          <div className="divide-y rounded-lg border">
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

          {/* Older signature images can contain dark ink in either theme. */}
          {contract.signatureImageUrl && (
            <div className="space-y-1.5">
              <p className="text-muted-foreground text-xs font-medium">
                Signature
              </p>
              <div className="bg-primary-foreground inline-block rounded-lg border p-3">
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
            <p className="text-muted-foreground text-xs font-medium">
              Signature hash (SHA-256)
            </p>
            <div className="flex items-center gap-2">
              <code className="bg-muted text-muted-foreground min-w-0 flex-1 truncate rounded px-2 py-1.5 font-mono text-xs">
                {contract.signatureHash ?? "—"}
              </code>
            </div>

            {contract.signatureIntegrity === "verified" && (
              <div className="text-success flex items-center gap-1.5 text-xs">
                <CheckCircle2 size={13} />
                Signature hash verified
              </div>
            )}
            {contract.signatureIntegrity === "tampered" && (
              <div className="text-danger flex items-center gap-1.5 text-xs">
                <XCircle size={13} />
                Integrity check failed
              </div>
            )}
            {contract.signatureIntegrity === "legacy_unverifiable" && (
              <p className="text-muted-foreground text-xs">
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
              className="bg-card border-control hover:border-accent-blue hover:bg-accent-blue-soft transition-control inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-md border text-xs font-medium shadow-(--shadow-control) pointer-coarse:min-h-11"
            >
              <Download size={13} />
              Download signed PDF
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
    neutral: "bg-muted text-muted-foreground",
    amber: "bg-warning-soft text-warning",
    emerald: "bg-success-soft text-success",
    blue: "bg-muted text-info",
  };
  return (
    <div className="flex items-start gap-3">
      <div
        className={cn("mt-0.5 shrink-0 rounded-full p-1.5", colorMap[color])}
      >
        {icon}
      </div>
      <div>
        <p className="text-foreground text-sm font-medium">{label}</p>
        <p className="text-muted-foreground mt-0.5 text-xs">{time}</p>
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
      <span className="text-muted-foreground shrink-0 text-xs">{label}</span>
      <span
        className={cn(
          "text-foreground text-right text-xs wrap-anywhere tabular-nums",
          mono && "font-mono",
        )}
      >
        {value}
      </span>
    </div>
  );
}
