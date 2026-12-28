import { and, asc, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, invoices as i } from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import {
  utcInvoiceDay,
  type InvoiceStatus,
  type ListInvoicesInput,
} from "../schemas";

const pageSize = 100;

/** SQL counterpart of effectiveInvoiceStatus for filtering before pagination. */
export function statusExpression(today: string) {
  return sql<InvoiceStatus>`case when ${i.status}='sent' and ${i.dueDate}<${today}::date then 'overdue' else ${i.status} end`;
}

type Group = {
  status: InvoiceStatus;
  currency: string;
  count: number;
  cents: number;
};
function summarize(groups: Group[], status?: InvoiceStatus) {
  const counts = { all: 0, draft: 0, sent: 0, overdue: 0, paid: 0 };
  const currencies = new Map<
    string,
    {
      currency: string;
      issuedCount: number;
      paidCount: number;
      paidCents: number;
      outstandingCount: number;
      outstandingCents: number;
      overdueCount: number;
      overdueCents: number;
    }
  >();
  for (const group of groups) {
    const { count, currency, cents } = group;
    counts.all += count;
    counts[group.status] += count;
    if (status && status !== group.status) continue;
    const summary = currencies.get(currency) ?? {
      currency,
      issuedCount: 0,
      paidCount: 0,
      paidCents: 0,
      outstandingCount: 0,
      outstandingCents: 0,
      overdueCount: 0,
      overdueCents: 0,
    };
    currencies.set(currency, summary);
    if (group.status === "draft") continue;
    summary.issuedCount += count;
    if (group.status === "paid") {
      summary.paidCount += count;
      summary.paidCents += cents;
    } else {
      summary.outstandingCount += count;
      summary.outstandingCents += cents;
      if (group.status === "overdue") {
        summary.overdueCount += count;
        summary.overdueCents += cents;
      }
    }
  }
  return {
    totalCount: counts[status ?? "all"],
    counts,
    summaries: [...currencies.values()],
  };
}

/** Page the authorized result, aggregating all matching rows before applying a cursor. */
export async function getInvoicePage(
  orgId: string,
  userId: string,
  input: ListInvoicesInput = {},
) {
  const ctx = { orgId, userId };
  return withRLS(ctx, async (tx) => {
    const role = await getActiveOrgRole(tx, ctx);
    const {
      search,
      from,
      to,
      cursor,
      status,
      clientId,
      projectId,
      sortBy,
      sortDir,
    } = input;
    const effective = statusExpression(utcInvoiceDay());
    const join = and(eq(clients.id, i.clientId), eq(clients.orgId, i.orgId));
    const filters = and(
      eq(i.orgId, orgId),
      !role
        ? sql`false`
        : role === "client"
          ? and(
              ne(i.status, "draft"),
              eq(clients.userId, userId),
              eq(clients.status, "active"),
            )
          : undefined,
      clientId ? eq(i.clientId, clientId) : undefined,
      projectId ? eq(i.projectId, projectId) : undefined,
      from ? gte(i.createdAt, new Date(from)) : undefined,
      to ? lt(i.createdAt, new Date(to)) : undefined,
      search
        ? sql`strpos(lower(concat_ws(' ', 'inv-'||${i.number}, '#'||${i.number}, ${i.amountCents}, replace(${clients.companyName},',',' '), ${clients.contactName}, ${clients.email})),lower(${search}))>0`
        : undefined,
    );
    const groups = await tx
      .select({
        currency: i.currency,
        status: effective,
        count: sql`count(*)`.mapWith(Number),
        cents: sql`sum(${i.amountCents})`.mapWith(Number),
      })
      .from(i)
      .innerJoin(clients, join)
      .where(filters)
      .groupBy(i.currency, sql`2`)
      .orderBy(i.currency);

    // Keep PostgreSQL microseconds in the cursor. JS Date truncation skips tied rows.
    const stamp = sql<string>`to_char(${i.createdAt} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
    const value =
      sortBy === "amount"
        ? i.amountCents
        : sortBy === "number"
          ? i.number
          : sortBy === "due"
            ? sql<number>`coalesce(${i.dueDate} - date '1970-01-01',0)`
            : sql<number>`0::int`;
    const sort = sortDir === "asc" ? asc : desc;
    const operator = sortDir === "asc" ? sql`>` : sql`<`;
    const continuation = cursor
      ? sql`(${value},${i.createdAt},${i.id}) ${operator} (${cursor.sortValue}::int,${cursor.createdAt}::timestamptz,${cursor.id}::uuid)`
      : undefined;
    const rows = await tx
      .select({
        id: i.id,
        orgId: i.orgId,
        clientId: i.clientId,
        projectId: i.projectId,
        number: i.number,
        status: effective,
        dueDate: i.dueDate,
        currency: i.currency,
        amountCents: i.amountCents,
        taxRateBasisPoints: i.taxRateBasisPoints,
        pdfUrl: i.pdfUrl,
        pdfStatus: i.pdfStatus,
        pdfGeneratedAt: i.pdfGeneratedAt,
        createdAt: i.createdAt,
        updatedAt: i.updatedAt,
        client: {
          id: clients.id,
          companyName: clients.companyName,
          email: clients.email,
          contactName: clients.contactName,
        },
        position: { stamp, sortValue: value },
      })
      .from(i)
      .innerJoin(clients, join)
      .where(
        and(filters, status ? eq(effective, status) : undefined, continuation),
      )
      .orderBy(sort(value), sort(i.createdAt), sort(i.id))
      .limit(pageSize + 1);
    const last = rows[pageSize - 1];
    const nextCursor =
      rows.length > pageSize && last
        ? {
            createdAt: last.position.stamp,
            id: last.id,
            sortValue: last.position.sortValue,
          }
        : null;
    const items = rows.slice(0, pageSize).map(({ position, ...row }) => {
      void position;
      return row;
    });
    return { items, nextCursor, ...summarize(groups, status) };
  });
}
