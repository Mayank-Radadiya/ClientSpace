"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Building2, Check, Loader2 } from "lucide-react";
import { switchOrgAction } from "./actions";
import { cn } from "@/lib/utils";

type Organization = {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: string;
};

type OrgSwitcherGridProps = {
  organizations: Organization[];
  currentOrgId: string;
};

export function OrgSwitcherGrid({
  organizations,
  currentOrgId,
}: OrgSwitcherGridProps) {
  const [isPending, startTransition] = useTransition();
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null);

  const handleSwitch = (orgId: string) => {
    setSwitchingOrgId(orgId);
    startTransition(async () => {
      await switchOrgAction(orgId);
    });
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {organizations.map((org) => {
        const isActive = org.orgId === currentOrgId;
        const isSwitching = switchingOrgId === org.orgId && isPending;

        return (
          <button
            key={org.orgId}
            type="button"
            data-interactive={isActive ? undefined : "true"}
            onClick={() => handleSwitch(org.orgId)}
            disabled={isActive || isPending}
            aria-current={isActive ? "true" : undefined}
            className={cn(
              "group bg-card text-card-foreground transition-control focus-visible:ring-ring focus-visible:ring-offset-background relative flex min-h-40 flex-col justify-between rounded-xl border p-5 text-left shadow-(--shadow-panel) outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
              isActive
                ? "border-accent-blue/50 bg-accent-blue-soft/35 ring-accent-blue/25 cursor-default ring-1"
                : "border-border hover:border-border-strong cursor-pointer hover:shadow-(--shadow-lift) motion-safe:active:scale-[0.99]",
              isPending && !isSwitching && "pointer-events-none opacity-50",
              isSwitching && "opacity-80",
            )}
          >
            <div className="flex w-full items-start justify-between gap-3">
              <span
                className={cn(
                  "transition-control flex size-10 shrink-0 items-center justify-center rounded-lg border",
                  isActive
                    ? "border-accent-blue/30 bg-accent-blue-soft text-accent-blue"
                    : "border-border bg-muted text-muted-foreground group-hover:border-accent-blue/30 group-hover:bg-accent-blue-soft group-hover:text-accent-blue",
                )}
              >
                <Building2 className="size-5" aria-hidden="true" />
              </span>

              {isActive && (
                <span className="bg-accent-blue-soft text-accent-blue inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap">
                  <Check className="size-3" aria-hidden="true" />
                  Active
                </span>
              )}
            </div>

            <div className="mt-4 min-w-0 space-y-1">
              <h2 className="text-foreground truncate text-base font-semibold tracking-tight">
                {org.orgName}
              </h2>
              <p className="text-muted-foreground text-xs">
                Role: <span className="capitalize">{org.role}</span>
              </p>
            </div>

            <div className="border-border mt-4 flex items-center justify-between border-t pt-3 text-xs">
              {isActive ? (
                <span className="text-accent-blue font-medium">
                  Current workspace
                </span>
              ) : isSwitching ? (
                <span className="text-muted-foreground inline-flex items-center gap-1.5 font-medium">
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  Switching…
                </span>
              ) : (
                <>
                  <span className="text-muted-foreground group-hover:text-foreground transition-control font-medium">
                    Switch workspace
                  </span>
                  <ArrowRight
                    className="text-muted-foreground group-hover:text-accent-blue transition-control size-3.5 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
