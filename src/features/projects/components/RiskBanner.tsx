"use client";
// src/features/projects/components/RiskBanner.tsx
// Conditional risk banner above the tab bar.
// Dismissed state persists in sessionStorage per projectId.
// Fix 12: Tailwind semantic classes only.

import { useRiskDismissal } from "../hooks/useRiskDismissal";
import { motion, AnimatePresence } from "motion/react";
import { AlertTriangle, AlertCircle, X } from "lucide-react";
import type { RiskLevel } from "./types";

interface RiskBannerProps {
  riskLevel: RiskLevel;
  milestonesAtRisk: number;
  deadline: string;
  projectId: string;
}

export function RiskBanner({
  riskLevel,
  milestonesAtRisk,
  deadline,
  projectId,
}: RiskBannerProps) {
  const [dismissed, handleDismiss] = useRiskDismissal(
    `dismissed_risk_${projectId}`,
  );

  if (riskLevel === "low" || dismissed) return null;

  const isHigh = riskLevel === "high";
  const deadlineLabel = new Date(deadline).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const message = isHigh
    ? `At current pace, ${milestonesAtRisk} milestone${milestonesAtRisk !== 1 ? "s" : ""} will miss the ${deadlineLabel} deadline.`
    : `This project is behind schedule. ${milestonesAtRisk} milestone${milestonesAtRisk !== 1 ? "s" : ""} are at risk.`;

  return (
    <AnimatePresence>
      <motion.div
        key="risk-banner"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className={[
          "flex items-center justify-between gap-3 border px-6 py-2.5",
          isHigh
            ? "border-danger/25 bg-danger-soft text-danger"
            : "border-warning/25 bg-warning-soft text-warning",
        ].join(" ")}
        role="alert"
        aria-live="polite"
      >
        <div className="flex items-center gap-2 text-sm font-medium">
          {isHigh ? <AlertTriangle size={15} /> : <AlertCircle size={15} />}
          {message}
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded p-1 opacity-75 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          aria-label="Dismiss risk warning"
        >
          <X size={14} />
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
