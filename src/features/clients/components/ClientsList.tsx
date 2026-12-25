"use client";

import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { CUBIC_BEZIER } from "../constants";
import { formatRelative, formatCents } from "../utils/formatters";
import type { ClientListItem, ClientDisplayStatus } from "../client.types";
import { ClientAvatar } from "./ClientAvatar";
import { ClientActionsMenu } from "./ClientActionsMenu";
import { StatusDropdown } from "./StatusDropdown";

type ClientsListProps = {
  clients: ClientListItem[];
  selected: Set<string>;
  onToggleAll: () => void;
  onToggle: (id: string, shift: boolean) => void;
  onEdit: (client: ClientListItem) => void;
  onDelete: (client: ClientListItem) => void;
  onArchive: (client: ClientListItem) => void;
  onStatusChange: (id: string, status: ClientDisplayStatus) => void;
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
  onStatusChange,
  allSelected,
  someSelected,
  role,
}: ClientsListProps) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";

  return (
    <div className="border-border overflow-x-auto rounded-2xl border">
      <table className="w-full">
        <thead>
          <tr className="border-border bg-muted/30 border-b">
            {/* Select all */}
            {canManage && (
              <th className="w-12 px-4 py-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-label="Select all visible clients"
                  aria-checked={someSelected ? "mixed" : allSelected}
                  onClick={onToggleAll}
                  className={cn(
                    "mx-auto flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 transition-all duration-150",
                    allSelected
                      ? "border-primary bg-primary"
                      : someSelected
                        ? "border-primary bg-transparent"
                        : "border-border hover:border-primary bg-transparent",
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
            <th className="text-muted-foreground px-4 py-3 text-left text-[9px] font-bold tracking-[0.22em] uppercase">
              Client
            </th>
            <th className="text-muted-foreground px-4 py-3 text-left text-[9px] font-bold tracking-[0.22em] uppercase">
              Status
            </th>
            <th className="text-muted-foreground px-4 py-3 text-right text-[9px] font-bold tracking-[0.22em] uppercase">
              Projects
            </th>
            <th className="text-muted-foreground px-4 py-3 text-right text-[9px] font-bold tracking-[0.22em] uppercase">
              Outstanding
            </th>
            <th className="text-muted-foreground px-4 py-3 text-left text-[9px] font-bold tracking-[0.22em] uppercase">
              Last Active
            </th>
            <th className="w-12 px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {clients.map((client, index) => {
            const isSelected = selected.has(client.id);
            return (
              <motion.tr
                key={client.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{
                  duration: 0.15,
                  delay: index * 0.025,
                  ease: CUBIC_BEZIER,
                }}
                className={cn(
                  "border-border group cursor-pointer border-b transition-colors duration-100",
                  isSelected ? "bg-primary/5" : "hover:bg-muted/30",
                  client.displayStatus === "archived" && "opacity-60",
                )}
                onClick={() => router.push(`/clients/${client.id}`)}
              >
                {/* Checkbox */}
                {canManage && (
                  <td className="w-12 px-4 py-4">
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
                        "mx-auto flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 transition-all duration-150",
                        isSelected
                          ? "border-primary bg-primary"
                          : "border-border hover:border-primary bg-transparent",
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
                <td className="px-4 py-4">
                  <div className="flex items-center gap-3">
                    <ClientAvatar
                      companyName={client.companyName}
                      contactName={client.contactName}
                      email={client.email}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-foreground truncate text-[13px] font-semibold">
                        {client.companyName || client.email}
                      </p>
                      <p className="text-muted-foreground truncate text-[11px]">
                        {client.contactName ? `${client.contactName} · ` : ""}
                        {client.email}
                      </p>
                    </div>
                  </div>
                </td>

                {/* Status */}
                <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
                  <StatusDropdown
                    status={client.displayStatus}
                    interactive={false}
                  />
                </td>

                {/* Projects */}
                <td className="px-4 py-4 text-right">
                  <span className="text-foreground text-[18px] font-(--font-metrics) tabular-nums">
                    {client.activeProjectCount}
                  </span>
                </td>

                {/* Outstanding */}
                <td className="px-4 py-4 text-right">
                  <span
                    className={cn(
                      "text-[13px] font-(--font-metrics) tabular-nums",
                      client.outstandingAmountCents > 0
                        ? "text-amber-500"
                        : "text-muted-foreground",
                    )}
                  >
                    {client.outstandingAmountCents > 0
                      ? formatCents(client.outstandingAmountCents)
                      : "—"}
                  </span>
                </td>

                {/* Last active */}
                <td className="px-4 py-4">
                  <span className="text-muted-foreground text-[11px] tabular-nums">
                    {formatRelative(client.lastActivityAt)}
                  </span>
                </td>

                {/* Actions */}
                <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                    <button
                      onClick={() => router.push(`/clients/${client.id}`)}
                      className="border-primary/30 text-primary hover:bg-primary/10 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold tracking-[0.15em] uppercase transition-colors"
                    >
                      View
                    </button>
                    <ClientActionsMenu
                      client={client}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onArchive={onArchive}
                      role={role}
                    />
                  </div>
                </td>
              </motion.tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
