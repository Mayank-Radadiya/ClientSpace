"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Shield } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";
import { QueryError } from "@/components/global/QueryError";
import { DashboardRiskBanner } from "./DashboardRiskBanner";

export function ProjectHealthSection() {
  const [collapsed, setCollapsed] = useState(false);
  const { data, isLoading, isError, isFetching, refetch } =
    trpc.projects.getHealthSummaries.useQuery(undefined, {
      refetchInterval: 5 * 60 * 1000,
    });
  const hasWarnings = !!data?.length && !isError;
  const Chevron = collapsed ? ChevronDown : ChevronUp;

  return (
    <Card className="min-w-0">
      <h2 className="text-base font-semibold">
        {hasWarnings ? (
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="hover:bg-muted/60 focus-visible:ring-ring flex min-h-11 w-full items-center gap-2 rounded-xl px-4 py-3 text-left focus-visible:ring-2 focus-visible:outline-none"
            aria-expanded={!collapsed}
            aria-controls="health-banners"
          >
            <Shield
              aria-hidden="true"
              className="text-muted-foreground size-4 shrink-0"
            />
            Project health warnings
            <Chevron
              aria-hidden="true"
              className="text-muted-foreground ml-auto size-4 shrink-0"
            />
          </button>
        ) : (
          <span className="block px-4 pt-4">Project health warnings</span>
        )}
      </h2>
      {isLoading ? (
        <Skeleton className="m-4 h-14" />
      ) : isError || !data ? (
        <QueryError
          className="p-4"
          message="Unable to load project health warnings."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : data.length === 0 ? (
        <p className="text-muted-foreground px-4 pt-2 pb-4 text-sm">
          No project health warnings recorded.
        </p>
      ) : (
        <div
          id="health-banners"
          hidden={collapsed}
          className="space-y-2 px-3 pb-3 empty:p-0"
        >
          {data.map((summary) => (
            <DashboardRiskBanner
              key={summary.id}
              {...summary}
              generatedAt={new Date(summary.generatedAt)}
            />
          ))}
        </div>
      )}
    </Card>
  );
}
