"use client";

import { useRouter } from "next/navigation";
import {
  Archive,
  Edit2,
  Eye,
  FileText,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ClientListItem } from "../client.types";

export function ClientActionsMenu({
  client,
  onEdit,
  onDelete,
  onArchive,
  role,
}: {
  client: ClientListItem;
  onEdit: (client: ClientListItem) => void;
  onDelete: (client: ClientListItem) => void;
  onArchive: (client: ClientListItem) => void;
  role: "owner" | "admin" | "member" | "client";
}) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`Actions for ${client.companyName || client.email}`}
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-primary flex size-8 items-center justify-center rounded-full focus-visible:ring-2"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuItem onSelect={() => router.push(`/clients/${client.id}`)}>
          <Eye /> View client
        </DropdownMenuItem>
        {canManage && (
          <DropdownMenuItem onSelect={() => onEdit(client)}>
            <Edit2 /> Edit
          </DropdownMenuItem>
        )}
        {canManage && (
          <DropdownMenuItem
            onSelect={() =>
              router.push(`/invoices/create?clientId=${client.id}`)
            }
          >
            <FileText /> Create invoice
          </DropdownMenuItem>
        )}
        {canManage && client.displayStatus !== "archived" && (
          <DropdownMenuItem onSelect={() => onArchive(client)}>
            <Archive /> Archive
          </DropdownMenuItem>
        )}
        {canManage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => onDelete(client)}
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
