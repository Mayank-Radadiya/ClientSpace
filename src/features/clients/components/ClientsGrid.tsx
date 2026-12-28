"use client";

import Link from "next/link";
import { Check, Clock, Edit2, Eye, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ClientListItem } from "../client.types";
import { formatRelative } from "../utils/formatters";
import { formatCurrencyTotals } from "@/lib/analytics-format";
import { ClientActionsMenu } from "./ClientActionsMenu";
import { ClientAvatar } from "./ClientAvatar";
import { StatusBadge } from "./ClientStatusBadge";

type ClientsGridProps = {
  clients: ClientListItem[];
  selected: Set<string>;
  onToggle: (id: string, shift: boolean) => void;
  onEdit: (client: ClientListItem) => void;
  onDelete: (client: ClientListItem) => void;
  onArchive: (client: ClientListItem) => void;
  role: "owner" | "admin" | "member" | "client";
};

export function ClientsGrid({
  clients,
  selected,
  onToggle,
  onEdit,
  onDelete,
  onArchive,
  role,
}: ClientsGridProps) {
  const canManage = role === "owner" || role === "admin";
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3">
      {clients.map((client) => {
        const name = client.companyName || client.email;
        const href = `/clients/${client.id}`;
        const checked = selected.has(client.id);
        return (
          <Card
            key={client.id}
            data-interactive="true"
            className={cn(
              "group has-[a:hover]:border-accent-blue min-w-0",
              checked && "border-accent-blue",
            )}
          >
            <div className="relative flex flex-1 flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <ClientAvatar
                  companyName={client.companyName}
                  contactName={client.contactName}
                  email={client.email}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-semibold">
                    <Link
                      href={href}
                      className="focus-visible:after:outline-ring hover:text-link rounded-sm after:absolute after:inset-0 after:rounded-(--radius-panel) focus-visible:after:outline-2"
                    >
                      {name}
                    </Link>
                  </h2>
                  {client.contactName && (
                    <p className="text-muted-foreground truncate text-xs">
                      {client.contactName}
                    </p>
                  )}
                  {client.companyName && (
                    <p className="text-muted-foreground truncate text-xs">
                      {client.email}
                    </p>
                  )}
                </div>
                {canManage && (
                  <div className="relative z-10 -mt-1 -mr-2 flex items-center">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="pointer-coarse:size-11"
                      role="checkbox"
                      aria-checked={checked}
                      aria-label={`Select ${name}`}
                      onClick={(event) => onToggle(client.id, event.shiftKey)}
                    >
                      <span
                        className={cn(
                          "border-control flex size-4 items-center justify-center rounded-xs border",
                          checked &&
                            "border-primary bg-primary text-primary-foreground",
                        )}
                      >
                        {checked && (
                          <Check aria-hidden="true" className="size-3!" />
                        )}
                      </span>
                    </Button>
                    <ClientActionsMenu
                      client={client}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onArchive={onArchive}
                      role={role}
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge
                  status={client.displayStatus}
                  pendingInvite={client.pendingInvite}
                />
                <span className="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {formatRelative(client.lastActivityAt)}
                </span>
              </div>
              <dl className="border-border mt-auto grid grid-cols-2 gap-2 border-t pt-3 text-sm tabular-nums">
                <div>
                  <dt className="text-muted-foreground text-xs">Projects</dt>
                  <dd className="font-medium">{client.activeProjectCount}</dd>
                </div>
                <div className="text-right">
                  <dt className="text-muted-foreground text-xs">Outstanding</dt>
                  <dd
                    className={cn(
                      "font-medium break-words",
                      client.outstandingByCurrency.some(
                        ({ amountCents }) => amountCents > 0,
                      ) && "text-warning",
                    )}
                  >
                    {formatCurrencyTotals(client.outstandingByCurrency)}
                  </dd>
                </div>
              </dl>
            </div>
            <div
              className={cn(
                "border-border divide-border grid divide-x border-t",
                canManage ? "grid-cols-3" : "grid-cols-1",
              )}
            >
              {canManage && (
                <>
                  <Button
                    variant="ghost"
                    className="rounded-none pointer-coarse:min-h-11"
                    onClick={() => onEdit(client)}
                  >
                    <Edit2 aria-hidden="true" /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    className="rounded-none pointer-coarse:min-h-11"
                    asChild
                  >
                    <Link href={`/invoices/create?clientId=${client.id}`}>
                      <FileText aria-hidden="true" /> Invoice
                    </Link>
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                className="text-link rounded-none pointer-coarse:min-h-11"
                asChild
              >
                <Link href={href}>
                  <Eye aria-hidden="true" /> View
                </Link>
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
