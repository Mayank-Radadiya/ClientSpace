import { formatCsv } from "@/features/reports/lib/report-format";
import type { ClientListItem } from "../client.types";

type ClientCsvRow = Pick<
  ClientListItem,
  | "id"
  | "companyName"
  | "contactName"
  | "email"
  | "displayStatus"
  | "activeProjectCount"
  | "outstandingAmountCents"
>;

export function getClientCsvRows<T extends Pick<ClientCsvRow, "id">>(
  clients: readonly T[],
  filteredClients: readonly T[],
  selectedIds: ReadonlySet<string>,
) {
  const selectedClients =
    selectedIds.size > 0 ? clients.filter(({ id }) => selectedIds.has(id)) : [];

  return {
    selectedClients,
    exportRows: selectedClients.length > 0 ? selectedClients : filteredClients,
  };
}

export function formatClientCsv(
  clients: readonly ClientCsvRow[],
): string | null {
  if (clients.length === 0) return null;

  return formatCsv([
    ["Company", "Contact", "Email", "Status", "Projects", "Outstanding"],
    ...clients.map((client) => [
      client.companyName ?? "",
      client.contactName ?? "",
      client.email,
      client.displayStatus,
      client.activeProjectCount,
      client.outstandingAmountCents / 100,
    ]),
  ]);
}
