const DAY_MS = 86_400_000;

type InvoiceDueDate = {
  status: string;
  dueDate: Date | string | null;
};

export function getOldestOverdueDays(
  invoices: readonly InvoiceDueDate[],
  today = new Date(),
): number {
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  let oldestOverdueDays = 0;

  for (const { status, dueDate } of invoices) {
    if (!dueDate || (status !== "sent" && status !== "overdue")) continue;

    const date = new Date(dueDate);
    if (!Number.isFinite(date.getTime())) continue;

    const day = date.toISOString().slice(0, 10);
    // Database due dates are calendar dates. Reject impossible dates that JS normalizes.
    if (
      typeof dueDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(dueDate) &&
      dueDate !== day
    )
      continue;

    const overdueDays = (todayUtc - Date.parse(day)) / DAY_MS;
    oldestOverdueDays = Math.max(oldestOverdueDays, overdueDays);
  }

  return oldestOverdueDays;
}
