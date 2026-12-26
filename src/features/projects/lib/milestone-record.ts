import { z } from "zod";
import type { milestones } from "@/db/schema";
import type { Milestone } from "../project-detail/types";
import { subTaskSchema } from "../schemas";

const storedSubTasks = z.array(z.unknown());
const legacySubTask = subTaskSchema
  .omit({ title: true })
  .extend({ label: z.string().min(1).max(500) });

type MilestoneRow = Pick<
  typeof milestones.$inferSelect,
  | "id"
  | "orgId"
  | "projectId"
  | "title"
  | "description"
  | "dueDate"
  | "completed"
  | "completedAt"
  | "order"
  | "priority"
  | "status"
  | "subTasks"
>;

/** Hydrate the same milestone shape from both SSR cache and live query rows. */
export function hydrateMilestone(row: MilestoneRow): Milestone {
  const subtasks = storedSubTasks.safeParse(row.subTasks);
  const completed = row.completed || row.status === "done";
  return {
    id: row.id,
    org_id: row.orgId,
    project_id: row.projectId,
    title: row.title,
    description: row.description ?? undefined,
    due_date: row.dueDate,
    completed,
    completed_at: row.completedAt
      ? new Date(row.completedAt).toISOString()
      : null,
    order: row.order,
    priority: row.priority,
    status: completed ? "done" : row.status,
    sub_tasks: (subtasks.data ?? []).flatMap((value) => {
      const current = subTaskSchema.safeParse(value);
      if (current.success) return [current.data];
      const legacy = legacySubTask.safeParse(value);
      if (!legacy.success) return [];
      const { id, label, completed } = legacy.data;
      return [{ id, title: label, completed }];
    }),
  };
}
