import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import {
  clients,
  currencyEnum,
  invoiceLineItems,
  invoices,
  timeEntries,
} from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import {
  claimInvoiceNumber,
  lockInvoiceNumbering,
} from "@/features/invoices/server/invoiceNumber";
import { MAX_DB_INTEGER, type convertInput } from "../schemas";
import { requireTimeProject, type TimeActor } from "./access";
import { roundedEntryCents } from "./money";

/** Creates a draft and links the selected time entries within the caller's RLS transaction. */
export async function convertTimeEntries(
  tx: TransactionScope,
  actor: TimeActor,
  input: z.output<typeof convertInput>,
) {
  const project = await requireTimeProject(tx, actor, input.projectId, true);
  const selected = await tx
    .select()
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.orgId, actor.orgId),
        eq(timeEntries.projectId, project.id),
        inArray(timeEntries.id, input.entryIds),
      ),
    )
    .orderBy(asc(timeEntries.id))
    .for("update");
  if (selected.length !== input.entryIds.length) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "One or more entries were not found on this project.",
    });
  }
  if (selected.some((entry) => entry.billedInvoiceId !== null)) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Some selected time was already billed. Refresh your selection.",
    });
  }
  if (selected.some((entry) => !entry.billable)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Select billable entries only.",
    });
  }
  const requestedCurrency = selected[0]?.currency;
  if (selected.some((entry) => entry.currency !== requestedCurrency)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Select entries in a single currency.",
    });
  }
  const currency = currencyEnum.enumValues.find(
    (supported) => supported === requestedCurrency,
  );
  if (!currency) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This currency is unavailable for invoices.",
    });
  }

  const [client] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(
      and(
        eq(clients.orgId, actor.orgId),
        eq(clients.id, project.clientId),
        eq(clients.status, "active"),
        eq(clients.lifecycleStatus, "active"),
      ),
    )
    .for("share");
  if (!client) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "The project needs an active client before you can invoice time.",
    });
  }

  const lines = selected.map((entry) => ({
    // Keep internal notes in the time log. Invoice quantities cannot represent exact minutes.
    description: `Project work (${entry.durationMinutes} min · ${entry.entryDate})`,
    quantity: "1",
    unitPriceCents: roundedEntryCents(
      entry.durationMinutes,
      entry.hourlyRateCents,
    ),
  }));
  if (lines.some(({ unitPriceCents }) => unitPriceCents <= 0)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Each invoice line must round to at least one cent. Adjust the rate or duration.",
    });
  }
  const amountCents = lines.reduce((sum, line) => sum + line.unitPriceCents, 0);
  if (amountCents > MAX_DB_INTEGER) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "The invoice total is too high. Select fewer entries or lower the rates.",
    });
  }

  await lockInvoiceNumbering(tx, actor.orgId);
  const role = await getActiveOrgRole(tx, actor);
  if (role !== "owner" && role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can create invoices.",
    });
  }
  const number = await claimInvoiceNumber(tx, actor.orgId);
  const [invoice] = await tx
    .insert(invoices)
    .values({
      orgId: actor.orgId,
      projectId: project.id,
      clientId: client.id,
      currency,
      amountCents,
      number,
      status: "draft",
    })
    .returning({ id: invoices.id });
  if (!invoice) throw new Error("Draft invoice was not created.");
  await tx
    .insert(invoiceLineItems)
    .values(lines.map((line) => ({ ...line, invoiceId: invoice.id })));
  const linked = await tx
    .update(timeEntries)
    .set({ billedInvoiceId: invoice.id, updatedAt: new Date() })
    .where(
      and(
        eq(timeEntries.orgId, actor.orgId),
        eq(timeEntries.projectId, project.id),
        inArray(timeEntries.id, input.entryIds),
        isNull(timeEntries.billedInvoiceId),
      ),
    )
    .returning({ id: timeEntries.id });
  if (linked.length !== selected.length) {
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "Some selected time could not be linked. Refresh your selection.",
    });
  }
  return invoice;
}
