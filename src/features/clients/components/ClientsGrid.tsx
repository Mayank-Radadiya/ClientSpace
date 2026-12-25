"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  AnimatedListItem,
  listContainerVariants,
} from "@/components/AnimatedListItem";
import { Edit2, FileText, Eye, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { CUBIC_BEZIER } from "../constants";
import { formatRelative, formatCents } from "../utils/formatters";
import type { ClientListItem } from "../client.types";
import { ClientAvatar } from "./ClientAvatar";
import { ClientActionsMenu } from "./ClientActionsMenu";
import { StatusDropdown } from "./StatusDropdown";
import type { ClientDisplayStatus } from "../client.types";

type GridCardProps = {
  client: ClientListItem;
  index: number;
  selected: boolean;
  onToggle: (id: string, shift: boolean) => void;
  onEdit: (client: ClientListItem) => void;
  onDelete: (client: ClientListItem) => void;
  onArchive: (client: ClientListItem) => void;
  onStatusChange: (id: string, status: ClientDisplayStatus) => void;
  role: "owner" | "admin" | "member" | "client";
};

function GridCard({
  client,
  index,
  selected,
  onToggle,
  onEdit,
  onDelete,
  onArchive,
  onStatusChange,
  role,
}: GridCardProps) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";
  const [hovered, setHovered] = useState(false);

  // Capitalize properly
  const formatName = (name: string) => {
    return name
      .toLowerCase()
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  return (
    <motion.div
      className={cn(
        "group bg-card relative flex min-w-0 flex-col overflow-hidden rounded-[16px] border transition-all duration-180 ease-out",
        selected
          ? "border-primary/40 shadow-md"
          : "border-border hover:border-primary/40 shadow-sm",
        hovered && "translate-y-[-2px]",
        client.displayStatus === "archived" && "opacity-60",
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => router.push(`/clients/${client.id}`)}
    >
      {/* Selection left border accent */}
      {selected && (
        <div className="bg-primary absolute top-0 left-0 h-full w-[3px]" />
      )}

      {/* ROW 1: Top Meta */}
      <div className="flex items-center justify-between px-5 pt-5 pb-2">
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Select ${client.companyName || client.email}`}
          hidden={!canManage}
          className="focus-visible:ring-primary z-10 rounded-sm focus-visible:ring-2"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(client.id, e.shiftKey);
          }}
        >
          <div
            className={cn(
              "flex h-4 w-4 cursor-pointer items-center justify-center rounded-[4px] border transition-all duration-150 active:scale-95",
              selected
                ? "border-primary bg-primary scale-110"
                : "border-muted-foreground/30 hover:border-primary dark:border-muted-foreground/30 dark:hover:border-primary",
            )}
          >
            {selected && (
              <svg
                className="h-2.5 w-2.5 text-white"
                viewBox="0 0 12 12"
                fill="none"
              >
                <path
                  d="M2 6l3 3 5-5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </button>

        <div className="z-10 ml-auto" onClick={(e) => e.stopPropagation()}>
          <ClientActionsMenu
            client={client}
            onEdit={onEdit}
            onDelete={onDelete}
            onArchive={onArchive}
            role={role}
          />
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col px-5 pb-5">
        {/* ROW 2: Identity */}
        <div className="mb-4 flex flex-col items-center gap-3 text-center">
          <ClientAvatar
            companyName={client.companyName}
            contactName={client.contactName}
            email={client.email}
            size="lg" // Larger avatar size 48px
          />
          <div className="w-full min-w-0">
            <h3 className="text-foreground truncate text-[17px] font-semibold tracking-tight">
              {client.companyName || client.email}
            </h3>
            <p className="text-muted-foreground truncate text-[12px]">
              {client.contactName
                ? formatName(client.contactName)
                : client.email}
            </p>
            <p className="text-muted-foreground/60 dark:text-muted-foreground/50 mx-auto mt-0.5 max-w-[220px] truncate text-[11px]">
              {client.email}
            </p>
          </div>
        </div>

        {/* ROW 3: Status Badge */}
        <div
          className="mb-4 flex justify-start"
          onClick={(e) => e.stopPropagation()}
        >
          <StatusDropdown status={client.displayStatus} interactive={false} />
        </div>

        {/* ROW 4: Tags */}
        <div className="mb-4 flex flex-wrap justify-start gap-1.5">
          <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[10px]">
            VIP
          </span>
          <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[10px]">
            Tech
          </span>
        </div>

        <div className="flex-1" />

        {/* ROW 5: KPI Cells */}
        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="border-border min-w-0 rounded-[8px] border px-2 py-2.5 sm:px-3">
            <p className="text-muted-foreground mb-1 text-[10px] tracking-[0.08em] uppercase">
              Projects
            </p>
            <p className="text-foreground text-[22px] leading-none font-(--font-metrics) tabular-nums">
              {client.activeProjectCount}
            </p>
          </div>
          <div className="border-border min-w-0 rounded-[8px] border px-2 py-2.5 sm:px-3">
            <p className="text-muted-foreground mb-1 text-[10px] tracking-[0.08em] break-words uppercase">
              Outstanding
            </p>
            <p
              className={cn(
                "text-[22px] leading-none font-(--font-metrics) break-all tabular-nums",
                client.outstandingAmountCents > 0
                  ? "text-warning"
                  : "text-muted-foreground",
              )}
            >
              {client.outstandingAmountCents > 0
                ? formatCents(client.outstandingAmountCents)
                : "$0.00"}
            </p>
          </div>
        </div>

        {/* ROW 6: Footer Meta */}
        <div className="text-muted-foreground mb-8 flex items-center gap-1.5 text-[11px] tabular-nums">
          <Clock className="h-3 w-3" />
          <span>{formatRelative(client.lastActivityAt)}</span>
        </div>
      </div>

      {/* ROW 7: Hover quick actions */}
      <div
        className={cn(
          "divide-border border-border bg-muted/50 dark:bg-muted/30 absolute inset-x-0 bottom-0 grid divide-x border-t transition-all duration-180 ease-out",
          canManage ? "grid-cols-3" : "grid-cols-1",
          hovered
            ? "translate-y-0 opacity-100"
            : "sm:pointer-events-none sm:translate-y-2 sm:opacity-0 sm:group-focus-within:pointer-events-auto sm:group-focus-within:translate-y-0 sm:group-focus-within:opacity-100",
        )}
      >
        {canManage && (
          <>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(client);
              }}
              className="group/btn text-muted-foreground hover:text-foreground dark:hover:text-foreground flex items-center justify-center gap-1.5 py-3 transition-colors hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/5"
            >
              <Edit2 className="h-4 w-4 transition-colors group-hover/btn:text-[var(--primary)] dark:group-hover/btn:text-[var(--primary)]" />
              <span className="text-[11px] uppercase">Edit</span>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/invoices/create?clientId=${client.id}`);
              }}
              className="group/btn text-muted-foreground hover:text-foreground dark:hover:text-foreground flex items-center justify-center gap-1.5 py-3 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            >
              <FileText className="h-4 w-4 transition-colors group-hover/btn:text-[var(--primary)] dark:group-hover/btn:text-[var(--primary)]" />
              <span className="text-[11px] uppercase">Invoice</span>
            </button>
          </>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            router.push(`/clients/${client.id}`);
          }}
          className="group/btn text-primary hover:bg-primary/10 flex items-center justify-center gap-1.5 py-3 transition-colors"
        >
          <Eye className="h-4 w-4" />
          <span className="text-[11px] uppercase">View</span>
        </button>
      </div>
    </motion.div>
  );
}

type ClientsGridProps = {
  clients: ClientListItem[];
  selected: Set<string>;
  onToggle: (id: string, shift: boolean) => void;
  onEdit: (client: ClientListItem) => void;
  onDelete: (client: ClientListItem) => void;
  onArchive: (client: ClientListItem) => void;
  onStatusChange: (id: string, status: ClientDisplayStatus) => void;
  role: "owner" | "admin" | "member" | "client";
};

export function ClientsGrid({
  clients,
  selected,
  onToggle,
  onEdit,
  onDelete,
  onArchive,
  onStatusChange,
  role,
}: ClientsGridProps) {
  return (
    <motion.div
      variants={listContainerVariants}
      initial="hidden"
      animate="show"
      className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-4"
    >
      {clients.map((client, index) => (
        <AnimatedListItem key={client.id}>
          <GridCard
            client={client}
            index={index}
            selected={selected.has(client.id)}
            onToggle={onToggle}
            onEdit={onEdit}
            onDelete={onDelete}
            onArchive={onArchive}
            onStatusChange={onStatusChange}
            role={role}
          />
        </AnimatedListItem>
      ))}
    </motion.div>
  );
}
