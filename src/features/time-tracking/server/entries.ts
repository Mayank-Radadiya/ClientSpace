import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import { projects, timeEntries } from "@/db/schema";
import type { budgetInput, logEntryInput, updateEntryInput } from "../schemas";
import {
  entryScope,
  projectScope,
  requireTimeMilestone,
  requireTimeProject,
  type TimeActor,
} from "./access";

/** Creates a time entry with ownership taken from the session. */
export async function logTimeEntry(
  tx: TransactionScope,
  actor: TimeActor,
  input: z.output<typeof logEntryInput>,
) {
  const project = await requireTimeProject(tx, actor, input.projectId);
  if (input.milestoneId)
    await requireTimeMilestone(tx, actor, project.id, input.milestoneId);
  const [entry] = await tx
    .insert(timeEntries)
    .values({
      ...input,
      projectId: project.id,
      orgId: actor.orgId,
      userId: actor.userId,
    })
    .returning();
  return entry!;
}

function entryNotFound() {
  return new TRPCError({ code: "NOT_FOUND", message: "Time entry not found." });
}

async function lockEditableEntry(
  tx: TransactionScope,
  actor: TimeActor,
  id: string,
) {
  const [entry] = await tx
    .select()
    .from(timeEntries)
    .where(and(entryScope(tx, actor), eq(timeEntries.id, id)))
    .for("update");

  if (!entry) throw entryNotFound();
  if (entry.billedInvoiceId) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This entry was already billed and can no longer be changed.",
    });
  }
  return entry;
}

/** Locks the entry before checking whether it can still be edited. */
export async function updateTimeEntry(
  tx: TransactionScope,
  actor: TimeActor,
  { id, ...changes }: z.output<typeof updateEntryInput>,
) {
  const current = await lockEditableEntry(tx, actor, id);
  const project = await requireTimeProject(
    tx,
    actor,
    changes.projectId ?? current.projectId,
  );
  const milestoneId =
    changes.milestoneId !== undefined
      ? changes.milestoneId
      : project.id === current.projectId
        ? current.milestoneId
        : null;
  if (milestoneId)
    await requireTimeMilestone(tx, actor, project.id, milestoneId);

  const [updated] = await tx
    .update(timeEntries)
    .set({
      ...changes,
      projectId: project.id,
      milestoneId,
      updatedAt: new Date(),
    })
    .where(
      and(
        entryScope(tx, actor),
        eq(timeEntries.id, current.id),
        isNull(timeEntries.billedInvoiceId),
      ),
    )
    .returning();
  if (!updated) throw entryNotFound();
  return updated;
}

/** Deletes an accessible entry only while it remains unbilled. */
export async function deleteTimeEntry(
  tx: TransactionScope,
  actor: TimeActor,
  id: string,
) {
  const entry = await lockEditableEntry(tx, actor, id);
  const [deleted] = await tx
    .delete(timeEntries)
    .where(
      and(
        entryScope(tx, actor),
        eq(timeEntries.id, entry.id),
        isNull(timeEntries.billedInvoiceId),
      ),
    )
    .returning({ id: timeEntries.id });
  if (!deleted) throw entryNotFound();
  return deleted;
}

/** Saves or clears the project time budget for a workspace manager. */
export async function setTimeBudget(
  tx: TransactionScope,
  actor: TimeActor,
  input: z.output<typeof budgetInput>,
) {
  const [project] = await tx
    .update(projects)
    .set({ budgetMinutes: input.budgetMinutes, updatedAt: new Date() })
    .where(and(projectScope(tx, actor), eq(projects.id, input.projectId)))
    .returning({ budgetMinutes: projects.budgetMinutes });
  if (!project)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Project not found in your workspace.",
    });
  return project;
}
