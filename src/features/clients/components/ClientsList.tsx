"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatRelative } from "../utils/formatters";
import { formatCurrencyTotals } from "@/lib/analytics-format";
import type { ClientListItem } from "../client.types";
import { ClientAvatar } from "./ClientAvatar";
import { ClientActionsMenu } from "./ClientActionsMenu";
import { StatusBadge } from "./ClientStatusBadge";
import { ClientsGrid } from "./ClientsGrid";

type ClientsListProps = {
  clients: ClientListItem[];
  selected: Set<string>;
  onToggleAll: () => void;
  onToggle: (id: string, shift: boolean) => void;
  onEdit: (client: ClientListItem) => void;
  onDelete: (client: ClientListItem) => void;
  onArchive: (client: ClientListItem) => void;
  allSelected: boolean;
  someSelected: boolean;
  role: "owner" | "admin" | "member" | "client";
};

export function ClientsList({
  clients,
  selected,
  onToggleAll,
  onToggle,
  onEdit,
  onDelete,
  onArchive,
  allSelected,
  someSelected,
  role,
}: ClientsListProps) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";

  return (
    <>
      <div className="space-y-2 @2xl:hidden">
        {canManage && (
          <Button
            variant="outline"
            size="sm"
            role="checkbox"
            aria-checked={someSelected ? "mixed" : allSelected}
            onClick={onToggleAll}
          >
            Select all visible clients
          </Button>
        )}
        <ClientsGrid
          clients={clients}
          selected={selected}
          onToggle={onToggle}
          onEdit={onEdit}
          onDelete={onDelete}
          onArchive={onArchive}
          role={role}
        />
      </div>
      <div className="border-border bg-card hidden overflow-x-auto rounded-(--radius-panel) border shadow-(--shadow-panel) @2xl:block">
        <table className="w-full">
          <thead>
            <tr className="border-border bg-muted/30 border-b">
              {/* Select all */}
              {canManage && (
                <th className="w-12 px-3 py-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-label="Select all visible clients"
                    aria-checked={someSelected ? "mixed" : allSelected}
                    onClick={onToggleAll}
                    className={cn(
                      "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background mx-auto flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:-inset-3",
                      allSelected
                        ? "border-primary bg-primary"
                        : someSelected
                          ? "border-primary bg-transparent"
                          : "border-control hover:border-accent-blue bg-transparent",
                    )}
                  >
                    {allSelected ? (
                      <svg
                        className="text-primary-foreground h-3 w-3"
                        viewBox="0 0 12 12"
                        fill="none"
                      >
                        <path
                          d="M2 6l3 3 5-5"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : someSelected ? (
                      <div className="bg-primary h-1.5 w-2.5 rounded-sm" />
                    ) : null}
                  </button>
                </th>
              )}
              <th className="text-muted-foreground px-3 py-3 text-left text-xs font-medium">
                Client
              </th>
              <th className="text-muted-foreground px-3 py-3 text-left text-xs font-medium">
                Status
              </th>
              <th className="text-muted-foreground px-3 py-3 text-right text-xs font-medium">
                Projects
              </th>
              <th className="text-muted-foreground px-3 py-3 text-right text-xs font-medium">
                Outstanding
              </th>
              <th className="text-muted-foreground px-3 py-3 text-left text-xs font-medium">
                Last active
              </th>
              <th className="w-12 px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => {
              const isSelected = selected.has(client.id);
              return (
                <tr
                  key={client.id}
                  className={cn(
                    "border-border transition-control cursor-pointer border-b last:border-b-0",
                    isSelected ? "bg-accent-blue-soft" : "hover:bg-muted/60",
                  )}
                  onClick={() => router.push(`/clients/${client.id}`)}
                >
                  {/* Checkbox */}
                  {canManage && (
                    <td className="w-12 px-3 py-3">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        aria-label={`Select ${client.companyName || client.email}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onToggle(client.id, event.shiftKey);
                        }}
                        className={cn(
                          "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background mx-auto flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:-inset-3",
                          isSelected
                            ? "border-primary bg-primary"
                            : "border-control hover:border-accent-blue bg-transparent",
                        )}
                      >
                        {isSelected && (
                          <svg
                            className="text-primary-foreground h-3 w-3"
                            viewBox="0 0 12 12"
                            fill="none"
                          >
                            <path
                              d="M2 6l3 3 5-5"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </button>
                    </td>
                  )}

                  {/* Client */}
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <ClientAvatar
                        companyName={client.companyName}
                        contactName={client.contactName}
                        email={client.email}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <Link
                          href={`/clients/${client.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="hover:text-link inline-block rounded-sm text-sm font-semibold break-words"
                        >
                          {client.companyName || client.email}
                        </Link>
                        <p className="text-muted-foreground text-xs break-all">
                          {client.contactName ? `${client.contactName} · ` : ""}
                          {client.email}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Status */}
                  <td
                    className="px-3 py-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <StatusBadge
                      status={client.displayStatus}
                      pendingInvite={client.pendingInvite}
                    />
                  </td>

                  {/* Projects */}
                  <td className="px-3 py-3 text-right">
                    <span className="text-foreground text-sm tabular-nums">
                      {client.activeProjectCount}
                    </span>
                  </td>

                  {/* Outstanding */}
                  <td className="px-3 py-3 text-right">
                    <span
                      className={cn(
                        "text-sm wrap-anywhere tabular-nums",
                        client.outstandingByCurrency.some(
                          ({ amountCents }) => amountCents > 0,
                        )
                          ? "text-warning"
                          : "text-muted-foreground",
                      )}
                    >
                      {formatCurrencyTotals(client.outstandingByCurrency)}
                    </span>
                  </td>

                  {/* Last active */}
                  <td className="px-3 py-3">
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {formatRelative(client.lastActivityAt)}
                    </span>
                  </td>

                  {/* Actions */}
                  <td
                    className="px-3 py-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-link"
                        onClick={() => router.push(`/clients/${client.id}`)}
                      >
                        View
                      </Button>
                      <ClientActionsMenu
                        client={client}
                        onEdit={onEdit}
                        onDelete={onDelete}
                        onArchive={onArchive}
                        role={role}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
