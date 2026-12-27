"use client";
// src/features/projects/components/ReportBuilderPanel.tsx
// Slide-over panel for configuring and generating a project PDF report.
// Fix 1: PDF generation happens in reportActions.ts which has `export const runtime = "nodejs"`.

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, FileDown, Mail, Check, Loader2 } from "lucide-react";
import {
  generateProjectPdf,
  sendReportToClient,
} from "@/features/projects/server/reportActions";
import type { Project, Milestone, Invoice } from "./types";

type ReportSectionKey =
  | "overview"
  | "milestones"
  | "files"
  | "invoices"
  | "activity";

const SECTIONS: { key: ReportSectionKey; label: string }[] = [
  { key: "overview", label: "Project overview" },
  { key: "milestones", label: "Milestone summary" },
  { key: "files", label: "Files & approvals" },
  { key: "invoices", label: "Invoice summary" },
  { key: "activity", label: "Activity log" },
];

interface ReportBuilderPanelProps {
  open: boolean;
  onClose: () => void;
  project: Project;
  milestones: Milestone[];
  invoices: Invoice[];
  clientEmail: string;
}

export function ReportBuilderPanel({
  open,
  onClose,
  project,
  clientEmail,
}: ReportBuilderPanelProps) {
  const [selectedSections, setSelectedSections] = useState<
    Set<ReportSectionKey>
  >(new Set(["overview", "milestones", "invoices"]));
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastAction, setLastAction] = useState<"none" | "downloaded" | "sent">(
    "none",
  );
  const [error, setError] = useState<string | null>(null);

  const toggleSection = (key: ReportSectionKey) => {
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDownload = async () => {
    setGenerating(true);
    setError(null);
    try {
      const result = await generateProjectPdf({
        projectId: project.id,
        sections: Array.from(selectedSections),
      });
      if (!result.success || !result.buffer) {
        setError(result.error ?? "Generation failed.");
        return;
      }
      // Trigger download in browser
      const blob = new Blob([new Uint8Array(result.buffer)], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename ?? "report.pdf";
      a.click();
      URL.revokeObjectURL(url);
      setLastAction("downloaded");
    } catch {
      setError("An unexpected error occurred.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSendToClient = async () => {
    setSending(true);
    setError(null);
    try {
      const result = await sendReportToClient({
        projectId: project.id,
        sections: Array.from(selectedSections),
      });
      if (!result.success) {
        setError(result.error ?? "Send failed.");
        return;
      }
      setLastAction("sent");
    } catch {
      setError("An unexpected error occurred.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 z-40 bg-(--inv-backdrop) backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-hidden
          />

          {/* Panel */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="border-border bg-popover fixed top-0 right-0 z-50 flex h-full w-full max-w-sm flex-col border-l shadow-(--shadow-popover)"
            role="dialog"
            aria-modal
            aria-label="Report builder"
          >
            {/* Header */}
            <div className="border-border flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="text-foreground text-sm font-semibold">
                  Report Builder
                </h2>
                <p className="text-muted-foreground text-xs">
                  Generate a project PDF report
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-md p-1 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                aria-label="Close report builder"
              >
                <X size={16} />
              </button>
            </div>

            {/* Section toggles */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <p className="text-muted-foreground mb-3 text-xs font-medium">
                Include sections
              </p>
              <ul className="flex flex-col gap-2">
                {SECTIONS.map((section) => (
                  <li key={section.key}>
                    <label
                      htmlFor={`section-${section.key}`}
                      className="border-border hover:bg-muted flex cursor-pointer items-center justify-between rounded-md border px-3 py-2.5 text-sm transition-colors"
                    >
                      {section.label}
                      <input
                        type="checkbox"
                        id={`section-${section.key}`}
                        checked={selectedSections.has(section.key)}
                        onChange={() => toggleSection(section.key)}
                        className="accent-primary h-3.5 w-3.5"
                      />
                    </label>
                  </li>
                ))}
              </ul>

              {error && (
                <p className="bg-danger-soft text-danger border-danger/20 mt-4 rounded-md border px-3 py-2 text-xs">
                  {error}
                </p>
              )}

              {lastAction !== "none" && (
                <div className="bg-success-soft text-success border-success/20 mt-4 flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
                  <Check size={12} />
                  {lastAction === "downloaded"
                    ? "PDF downloaded."
                    : `Report sent to ${clientEmail}.`}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="border-border flex flex-col gap-2 border-t px-5 py-4">
              <button
                type="button"
                id="report-download-btn"
                onClick={handleDownload}
                disabled={generating || selectedSections.size === 0}
                className="bg-primary text-primary-foreground hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Generating…
                  </>
                ) : (
                  <>
                    <FileDown size={14} />
                    Download PDF
                  </>
                )}
              </button>

              <button
                type="button"
                id="report-send-btn"
                onClick={handleSendToClient}
                disabled={sending || selectedSections.size === 0}
                className="border-border bg-background text-foreground hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Mail size={14} />
                    Send to {clientEmail.split("@")[0]}
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
