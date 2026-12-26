import {
  createWeeklyDraft,
  listWeeklyTargets,
  previousDigestWeek,
  weeklyPageSize,
} from "@/features/status-digests/server/weekly";
import { inngest } from "@/inngest/client";

export const generateWeeklyStatusDigests = inngest.createFunction(
  { id: "generate-weekly-status-digests", concurrency: { limit: 1 } },
  { cron: "0 7 * * 1" },
  async ({ event, step }) => {
    const period = previousDigestWeek(new Date(event.ts ?? Date.now()));
    let cursor: string | undefined;
    let created = 0;
    do {
      const targets = await step.run(`targets-${cursor ?? "first"}`, () =>
        listWeeklyTargets(cursor),
      );
      for (let offset = 0; offset < targets.length; offset += 3) {
        const group = targets.slice(offset, offset + 3);
        const count = await step.run(
          `drafts-${group[0]!.projectId}`,
          async () => {
            const results = await Promise.all(
              group.map((target) => createWeeklyDraft(target, period)),
            );
            return results.filter(Boolean).length;
          },
        );
        created += count;
      }
      cursor =
        targets.length === weeklyPageSize
          ? targets.at(-1)?.projectId
          : undefined;
    } while (cursor);
    return { ...period, created };
  },
);
