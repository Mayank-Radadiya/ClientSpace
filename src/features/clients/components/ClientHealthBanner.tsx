"use client";

import { useState, useSyncExternalStore } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Info,
  X,
  AlertCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatCurrencyTotals,
  type CurrencyAmount,
} from "@/lib/analytics-format";
import { getOldestOverdueDays } from "../utils/overdue-days";

// ─── Types ────────────────────────────────────────────────────────────────────

export type AlertSeverity = "critical" | "warning" | "info";

export interface ClientHealthAlert {
  severity: AlertSeverity;
  message: string;
  actions: Array<{ label: string; onClick: () => void }>;
  alertType: string; // used as part of sessionStorage dismissal key
}

interface ClientHealthBannerProps {
  clientId: string;
  alert: ClientHealthAlert | null;
  role: "owner" | "admin" | "member" | "client";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Compute alert from client data — call this in the parent and pass the result as `alert`. */
export function computeHealthAlert(client: {
  outstandingByCurrency: CurrencyAmount[];
  lastActivityAt: string | null;
  activeProjectCount: number;
  invitedAt: string | null;
  lifecycleStatus?: string;
  invoices?: (Parameters<typeof getOldestOverdueDays>[0][number] & {
    currency: string;
  })[];
  onSendReminder?: () => void;
  onCreateProject?: () => void;
  onAddNote?: () => void;
  onViewInvoice?: () => void;
}): ClientHealthAlert | null {
  const {
    outstandingByCurrency,
    lastActivityAt,
    activeProjectCount,
    invitedAt,
    lifecycleStatus,
    invoices = [],
  } = client;

  // The existing $500 threshold applies to USD balances and overdue USD invoices.
  const outstandingUSD = outstandingByCurrency.find(
    ({ currency }) => currency === "USD",
  );
  const oldestOverdueDays = getOldestOverdueDays(
    invoices.filter(({ currency }) => currency === "USD"),
  );
  if (oldestOverdueDays > 30 && (outstandingUSD?.amountCents ?? 0) > 50_000) {
    return {
      severity: "critical",
      alertType: "overdue_invoice",
      message: `Oldest overdue invoice is ${oldestOverdueDays} days late. ${formatCurrencyTotals(outstandingByCurrency)} total outstanding.`,
      actions: [
        client.onSendReminder && {
          label: "Send reminder",
          onClick: client.onSendReminder,
        },
        client.onViewInvoice && {
          label: "View invoices",
          onClick: client.onViewInvoice,
        },
      ].filter((action) => action !== undefined),
    };
  }

  // WARNING: no activity in > 45 days AND client is active
  if (lastActivityAt && lifecycleStatus === "active") {
    const daysSinceActivity = Math.floor(
      (Date.now() - new Date(lastActivityAt).getTime()) / 86_400_000,
    );
    if (daysSinceActivity > 45) {
      return {
        severity: "warning",
        alertType: "no_activity",
        message: `No activity in ${daysSinceActivity} days. This client may need a check-in.`,
        actions: [
          client.onCreateProject && {
            label: "Create project",
            onClick: client.onCreateProject,
          },
          client.onAddNote && { label: "Add note", onClick: client.onAddNote },
        ].filter((action) => action !== undefined),
      };
    }
  }

  // INFO: 0 projects and created > 14 days ago
  if (
    activeProjectCount === 0 &&
    invitedAt &&
    (Date.now() - new Date(invitedAt).getTime()) / 86_400_000 > 14
  ) {
    return {
      severity: "info",
      alertType: "no_projects",
      message: "No projects started yet. Ready to kick things off?",
      actions: [
        client.onCreateProject && {
          label: "New project",
          onClick: client.onCreateProject,
        },
      ].filter((action) => action !== undefined),
    };
  }

  return null;
}

// ─── Styling maps ─────────────────────────────────────────────────────────────

const SEVERITY_STYLES: Record<
  AlertSeverity,
  { wrapper: string; icon: LucideIcon; iconClass: string }
> = {
  critical: {
    wrapper: "bg-card border-border text-foreground",
    icon: AlertCircle,
    iconClass: "text-(--danger)",
  },
  warning: {
    wrapper: "bg-card border-border text-foreground",
    icon: AlertTriangle,
    iconClass: "text-warning",
  },
  info: {
    wrapper: "bg-card border-border text-foreground",
    icon: Info,
    iconClass: "text-info",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

function subscribeToDismissals(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function ClientHealthBanner({
  clientId,
  alert,
  role,
}: ClientHealthBannerProps) {
  const reducedMotion = useReducedMotion();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const visibleKey = useSyncExternalStore(
    subscribeToDismissals,
    () => {
      if (!alert || role === "client") return null;

      const today = new Date().toISOString().slice(0, 10);
      const key = `client_alert_dismissed_${clientId}_${alert.alertType}_${today}`;
      try {
        return sessionStorage.getItem(key) ? null : key;
      } catch {
        return key;
      }
    },
    () => null,
  );

  function handleDismiss() {
    if (!visibleKey) return;
    try {
      sessionStorage.setItem(visibleKey, "true");
    } catch {
      // The alert can still be dismissed for this visit.
    }
    setDismissedKey(visibleKey);
  }

  if (!alert || role === "client") return null;

  const styles = SEVERITY_STYLES[alert.severity];
  const Icon = styles.icon;

  return (
    <AnimatePresence>
      {visibleKey && visibleKey !== dismissedKey && (
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{
            duration: reducedMotion ? 0 : 0.2,
            ease: [0.165, 0.84, 0.44, 1],
          }}
          role={alert.severity === "critical" ? "alert" : "status"}
          aria-live={alert.severity === "critical" ? "assertive" : "polite"}
          className={cn(
            "mb-4 flex items-start justify-between gap-3 rounded-(--radius-panel) border px-4 py-3 shadow-(--shadow-panel)",
            styles.wrapper,
          )}
        >
          <div className="flex items-start gap-2.5">
            <Icon
              className={cn("mt-0.5 h-4 w-4 shrink-0", styles.iconClass)}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium tabular-nums">
                {alert.message}
              </p>
              {alert.actions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {alert.actions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      onClick={action.onClick}
                      className={cn(
                        "border-control text-link cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium pointer-coarse:min-h-11",
                        "transition-control hover:bg-accent-blue-soft focus-visible:ring-ring/70 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.985]",
                      )}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label={`Dismiss ${alert.severity} alert`}
            onClick={handleDismiss}
            className="text-muted-foreground transition-control hover:bg-accent-blue-soft hover:text-foreground focus-visible:ring-ring/70 focus-visible:ring-offset-background -mt-1 -mr-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:size-11"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
