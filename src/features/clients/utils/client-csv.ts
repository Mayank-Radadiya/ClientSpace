import { formatCsv } from "@/features/reports/lib/report-format";
import { getCurrencies } from "@/lib/analytics-format";
import type { ClientListItem } from "../client.types";

type ClientCsvRow = Pick<
  ClientListItem,
  | "id"
  | "companyName"
  | "contactName"
  | "email"
  | "displayStatus"
  | "activeProjectCount"
  | "outstandingByCurrency"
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

  const currencies = getCurrencies(
    clients.flatMap((client) => client.outstandingByCurrency),
  );
  const columns = currencies.length
    ? currencies.map((currency) => `Outstanding (${currency})`)
    : ["Outstanding"];

  return formatCsv([
    ["Company", "Contact", "Email", "Status", "Projects", ...columns],
    ...clients.map((client) => [
      client.companyName ?? "",
      client.contactName ?? "",
      client.email,
      client.displayStatus,
      client.activeProjectCount,
      ...(currencies.length
        ? currencies.map(
            (currency) =>
              (client.outstandingByCurrency.find(
                (balance) => balance.currency === currency,
              )?.amountCents ?? 0) / 100,
          )
        : [0]),
    ]),
  ]);
}
