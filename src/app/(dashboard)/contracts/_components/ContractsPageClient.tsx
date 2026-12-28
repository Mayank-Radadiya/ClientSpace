"use client";

// src/app/(dashboard)/contracts/_components/ContractsPageClient.tsx
// Contract list page — sortable table with status badges, actions, and new contract modal.

import { useState } from "react";
import Link from "next/link";
import { trpc } from "@/trpc/client";
import {
  ContractStatusBadge,
  contractStatuses,
} from "@/features/contracts/components/ContractStatusBadge";
import { NewContractModal } from "@/features/contracts/components/NewContractModal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { FileSignature, Plus, ArrowUpRight } from "lucide-react";

function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function deriveClientLabel(
  client:
    | { contactName: string | null; companyName: string | null; email: string }
    | null
    | undefined,
): string {
  if (!client) return "—";
  return client.companyName ?? client.contactName ?? client.email;
}

const columns =
  "grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_5.25rem_6.5rem_6.5rem_1rem] items-center gap-3 px-4";

export function ContractsPageClient({
  canManageContracts,
}: {
  canManageContracts: boolean;
}) {
  const [status, setStatus] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);

  const { data, isLoading, isError, isFetching, refetch } =
    trpc.contracts.list.useQuery({});

  const contracts = data ?? [];
  const visibleContracts = contracts.filter(
    (contract) => status === "all" || contract.status === status,
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5 p-4 sm:p-6 pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-w-11">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Contracts</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            Draft, send, and manage client e-signing contracts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/contracts/templates">Templates</Link>
          </Button>
          {canManageContracts && (
            <Button
              id="new-contract-btn"
              onClick={() => setModalOpen(true)}
              className="gap-2"
            >
              <Plus size={15} />
              New contract
            </Button>
          )}
        </div>
      </div>

      <Card className="@container min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3">
          <label htmlFor="contract-status" className="text-xs font-medium">
            Status
          </label>
          <select
            id="contract-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="border-control bg-card transition-control hover:border-accent-blue min-h-9 rounded-md border px-3 text-sm shadow-(--shadow-control) pointer-coarse:min-h-11"
          >
            <option value="all">All statuses</option>
            {Object.entries(contractStatuses).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {!isLoading && !isError && (
            <p
              role="status"
              className="text-muted-foreground ml-auto text-xs tabular-nums"
            >
              {visibleContracts.length}{" "}
              {visibleContracts.length === 1 ? "contract" : "contracts"}
            </p>
          )}
        </div>
        <div
          aria-hidden="true"
          className={cn(
            columns,
            "bg-muted/50 text-muted-foreground hidden border-b py-2.5 text-xs font-medium @[49rem]:grid",
          )}
        >
          <span>Title</span>
          <span>Client</span>
          <span>Project</span>
          <span>Status</span>
          <span>Sent</span>
          <span>Signed</span>
          <span />
        </div>
        {isLoading && (
          <div role="status" className="divide-y">
            <span className="sr-only">Loading contracts</span>
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="grid gap-2 px-4 py-4 @[49rem]:grid-cols-4"
              >
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="hidden h-4 w-1/2 @[49rem]:block" />
                <Skeleton className="hidden h-4 w-1/2 @[49rem]:block" />
              </div>
            ))}
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 p-8 text-sm"
          >
            <p>Couldn’t load contracts.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              Try again
            </Button>
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !isError && contracts.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
            <div className="bg-accent-blue-soft rounded-lg p-3">
              <FileSignature size={28} className="text-accent-blue" />
            </div>
            <div>
              <p className="text-foreground text-sm font-medium">
                No contracts yet
              </p>
              {canManageContracts && (
                <p className="text-muted-foreground mt-1 text-sm">
                  Create your first contract to get started.
                </p>
              )}
            </div>
            {canManageContracts && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(true)}
                className="mt-1 gap-2"
              >
                <Plus size={14} />
                New contract
              </Button>
            )}
          </div>
        )}

        {!isLoading &&
          !isError &&
          contracts.length > 0 &&
          visibleContracts.length === 0 && (
            <div className="space-y-3 p-8 text-center">
              <p className="text-muted-foreground text-sm">
                No contracts match this status.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStatus("all")}
              >
                Clear filter
              </Button>
            </div>
          )}

        {!isError && visibleContracts.length > 0 && (
          <ul aria-label="Contracts" className="divide-y">
            {visibleContracts.map((contract) => (
              <li key={contract.id}>
                <Link
                  href={`/contracts/${contract.id}`}
                  id={`contract-row-${contract.id}`}
                  className={cn(
                    "group transition-control hover:bg-accent-blue-soft grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-4 text-sm focus-visible:outline-offset-[-2px]",
                    "@[49rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_5.25rem_6.5rem_6.5rem_1rem] @[49rem]:items-center @[49rem]:gap-3",
                  )}
                >
                  <span className="group-hover:text-link font-medium wrap-anywhere">
                    {contract.title}
                  </span>
                  <span className="text-muted-foreground col-start-1 row-start-2 wrap-anywhere @[49rem]:col-start-auto @[49rem]:row-start-auto">
                    {deriveClientLabel(contract.client)}
                  </span>
                  <span className="text-muted-foreground col-start-1 text-xs wrap-anywhere @[49rem]:col-start-auto @[49rem]:text-sm">
                    <span className="@[49rem]:sr-only">Project: </span>
                    {contract.project?.name ?? "—"}
                  </span>
                  <span className="col-start-2 row-start-1 justify-self-end @[49rem]:col-start-auto @[49rem]:row-start-auto @[49rem]:justify-self-start">
                    <ContractStatusBadge status={contract.status} />
                  </span>
                  <span className="text-muted-foreground col-start-1 text-xs whitespace-nowrap tabular-nums @[49rem]:col-start-auto @[49rem]:text-sm">
                    <span className="@[49rem]:sr-only">Sent: </span>
                    {contract.status !== "draft"
                      ? formatDate(contract.updatedAt)
                      : "—"}
                  </span>
                  <span className="text-muted-foreground justify-self-end text-xs whitespace-nowrap tabular-nums @[49rem]:justify-self-start @[49rem]:text-sm">
                    <span className="@[49rem]:sr-only">Signed: </span>
                    {formatDate(contract.signedAt)}
                  </span>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="text-muted-foreground group-hover:text-link hidden size-4 @[49rem]:block"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canManageContracts && (
        <NewContractModal open={modalOpen} onOpenChange={setModalOpen} />
      )}
    </div>
  );
}
