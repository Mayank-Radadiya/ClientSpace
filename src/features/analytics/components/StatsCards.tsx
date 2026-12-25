"use client";

import { BriefcaseBusiness, ReceiptText, Users, Wallet } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { StatCard, StatCardSkeleton } from "@/components/ui/stat-card";
import {
  analyticsStatsSchema,
  formatInvoiceAggregate,
  invoiceAggregateNote,
} from "@/lib/analytics-format";
import { QueryError } from "@/components/global/QueryError";

export function StatsCards() {
  const query = trpc.analytics.getDashboardStats.useQuery();
  const stats = analyticsStatsSchema.safeParse(query.data);

  if (query.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
    );
  }

  if (query.isError || !stats.success) {
    return (
      <div className="bg-card rounded-xl border p-4">
        <QueryError
          message="Unable to load workspace metrics."
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      </div>
    );
  }

  return (
    <section aria-label="Workspace metrics" className="space-y-2">
      <p className="text-muted-foreground text-sm">{invoiceAggregateNote}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Paid invoice amount"
          value={formatInvoiceAggregate(stats.data.revenueTotalCents)}
          description="Unconverted"
          icon={Wallet}
        />
        <StatCard
          title="Outstanding invoice amount"
          value={formatInvoiceAggregate(stats.data.outstandingCents)}
          description="Draft and sent invoices, unconverted"
          icon={ReceiptText}
        />
        <StatCard
          title="Active Projects"
          value={stats.data.activeProjects}
          description="Non-archived projects"
          icon={BriefcaseBusiness}
        />
        <StatCard
          title="Active Clients"
          value={stats.data.activeClients}
          description="Current organization clients"
          icon={Users}
        />
      </div>
    </section>
  );
}
