import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const invoiceSteps = ["draft", "sent", "paid"] as const;
const contractSteps = ["draft", "sent", "viewed", "signed"] as const;

// Keep the status literals aligned with the schema without importing the database into UI.
export type LifecycleRailProps = (
  | { kind: "invoice"; status: (typeof invoiceSteps)[number] | "overdue" }
  | {
      kind: "contract";
      status: (typeof contractSteps)[number] | "declined" | "expired";
    }
  | {
      kind: "file";
      status: "pending_review" | "approved" | "changes_requested";
    }
) & { variant?: "default" | "compact"; className?: string };

const railLabels = {
  invoice: "Invoice lifecycle",
  contract: "Contract lifecycle",
  file: "File review lifecycle",
};

type Status = LifecycleRailProps["status"];
type Step = Status | "file_outcomes";

const stepLabels: Record<Step, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
  viewed: "Viewed",
  signed: "Signed",
  declined: "Declined",
  expired: "Expired",
  pending_review: "Pending review",
  approved: "Approved",
  changes_requested: "Changes requested",
  file_outcomes: "Approved or changes requested",
};

const currentStepColors: Partial<Record<Status, string>> = {
  pending_review: "text-warning",
  sent: "text-warning",
  draft: "text-muted-foreground",
  overdue: "text-danger",
  declined: "text-danger",
  expired: "text-danger",
  paid: "text-success",
  signed: "text-success",
  approved: "text-success",
  changes_requested: "text-warning",
};

function getSteps({ kind, status }: LifecycleRailProps): readonly Step[] {
  switch (kind) {
    case "invoice":
      return status === "overdue"
        ? ["draft", "sent", "overdue", "paid"]
        : invoiceSteps;
    case "contract":
      if (status === "declined" || status === "expired") {
        // The terminal status alone cannot tell us whether the recipient viewed it.
        return ["draft", "sent", status];
      }
      return contractSteps;
    case "file":
      return [
        "pending_review",
        status === "pending_review" ? "file_outcomes" : status,
      ];
  }
}

export function LifecycleRail(props: LifecycleRailProps) {
  const { kind, status, variant = "default", className } = props;
  const steps = getSteps(props);
  const currentIndex = steps.indexOf(status);
  const compact = variant === "compact";

  return (
    <ol
      role="list"
      aria-label={railLabels[kind]}
      className={cn(
        "flex flex-col items-start gap-y-2.5 text-xs leading-5 tabular-nums sm:flex-row sm:flex-wrap sm:items-center",
        className,
      )}
    >
      {steps.map((step, index) => {
        const current = index === currentIndex;
        const completed = index < currentIndex;

        return (
          <li
            key={step}
            aria-current={current ? "step" : undefined}
            className={cn(
              "sm:not-first:before:bg-border flex items-center gap-1.5 sm:not-first:ps-1.5 sm:not-first:before:h-px sm:not-first:before:w-2 sm:not-first:before:shrink-0",
              current
                ? (currentStepColors[status] ?? "text-link")
                : "text-muted-foreground",
              current && "font-semibold",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "transition-control border-border inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-xs leading-none font-medium",
                compact && "size-4.5",
                completed && "bg-muted",
                current && "border-current bg-current/5",
              )}
            >
              {completed ? <CheckIcon className="size-3" /> : index + 1}
            </span>
            {completed && <span className="sr-only">Completed: </span>}
            {index > currentIndex && (
              <span className="sr-only">Upcoming: </span>
            )}
            <span
              data-step-label=""
              className={cn(compact && !current && "sr-only")}
            >
              {stepLabels[step]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
