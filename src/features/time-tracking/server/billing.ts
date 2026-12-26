import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNull, lt, max, sql } from "drizzle-orm";
import type { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import {
  clients,
  currencyEnum,
  invoiceLineItems,
  invoices,
  organizations,
  orgMemberships,
  timeEntries,
} from "@/db/schema";
import {
  MAX_DB_INTEGER,
  MAX_TIME_DESCRIPTION_LENGTH,
  type convertInput,
} from "../schemas";
import { requireTimeProject, type TimeActor } from "./access";
import { roundedEntryCents } from "./money";

async function claimInvoiceNumber(tx: TransactionScope, actor: TimeActor) {
  // Every invoice creator must serialize counter claims on this same key.
  const lockKey = `invoice_numbering_${actor.orgId}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
  const [membership] = await tx
    .select({ userId: orgMemberships.userId })
    .from(orgMemberships)
    .where(
      and(
        eq(orgMemberships.orgId, actor.orgId),
        eq(orgMemberships.userId, actor.userId),
        inArray(orgMemberships.role, ["owner", "admin"]),
      ),
    );
  if (!membership)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can create invoices.",
    });

  const [live] = await tx
    .select({ highest: max(invoices.number) })
    .from(invoices)
    .where(eq(invoices.orgId, actor.orgId));
  const minimum = (live?.highest ?? 0) + 1;
  if (minimum >= MAX_DB_INTEGER) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "The workspace has reached its invoice numbering limit.",
    });
  }

  // The organization settings policy only permits owners to write. Use the
  // server role for this one counter field after verifying current membership.
  await tx.execute(sql`SELECT set_config('role', 'service_role', true)`);
  try {
    // Roll back a failed statement to the savepoint before restoring the role.
    const [claim] = await tx.transaction((counterTx) =>
      counterTx
        .update(organizations)
        .set({
          nextInvoiceNumber: sql`greatest(${organizations.nextInvoiceNumber}, ${minimum}::integer) + 1`,
        })
        .where(
          and(
            eq(organizations.id, actor.orgId),
            lt(organizations.nextInvoiceNumber, MAX_DB_INTEGER),
          ),
        )
        .returning({
          number: sql<number>`${organizations.nextInvoiceNumber} - 1`,
        }),
    );
    if (!claim) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "The workspace cannot allocate another invoice number.",
      });
    }
    return claim.number;
  } finally {
    await tx.execute(sql`SELECT set_config('role', 'authenticated', true)`);
  }
}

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

  const lines = selected.map((entry) => {
    const detailedDescription = `${entry.description} (${entry.durationMinutes} min · ${entry.entryDate})`;
    return {
      description:
        detailedDescription.length <= MAX_TIME_DESCRIPTION_LENGTH
          ? detailedDescription
          : entry.description.slice(0, MAX_TIME_DESCRIPTION_LENGTH),
      quantity: "1",
      // Invoice quantities cannot represent exact minutes at two decimal places.
      unitPriceCents: roundedEntryCents(
        entry.durationMinutes,
        entry.hourlyRateCents,
      ),
    };
  });
  const amountCents = lines.reduce((sum, line) => sum + line.unitPriceCents, 0);
  if (amountCents > MAX_DB_INTEGER) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "The invoice total is too high. Select fewer entries or lower the rates.",
    });
  }

  const number = await claimInvoiceNumber(tx, actor);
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
