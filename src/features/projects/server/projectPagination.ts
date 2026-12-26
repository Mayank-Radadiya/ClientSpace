import { z } from "zod";
import { PROJECT_PRIORITIES, PROJECT_STATUSES } from "../schemas";

export const projectListInput = z.object({
  search: z.string().trim().max(200).optional(),
  status: z
    .array(z.enum(PROJECT_STATUSES))
    .max(PROJECT_STATUSES.length)
    .optional(),
  priority: z
    .array(z.enum(PROJECT_PRIORITIES))
    .max(PROJECT_PRIORITIES.length)
    .optional(),
  overdue: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).default(50),
  cursor: z
    .string()
    .max(70)
    .refine((cursor) => {
      if (z.string().uuid().safeParse(cursor).success) return true;
      const [timestamp, id, ...rest] = cursor.split("/");
      return (
        rest.length === 0 &&
        z.string().datetime().safeParse(timestamp).success &&
        z.string().uuid().safeParse(id).success
      );
    })
    .optional(),
});

export type ProjectListInput = z.output<typeof projectListInput>;

/** Keep the lookahead row for the next page by anchoring on the last returned row. */
export function paginateProjects<T extends { id: string; cursorTime: string }>(
  rows: T[],
  limit: number,
) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > limit && last ? `${last.cursorTime}/${last.id}` : undefined,
  };
}
