import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { statusDigests } from "@/db/schema";

export const digestReviewFields = {
  summaryMarkdown: statusDigests.summaryMarkdown,
  rawOrders: sql<string>`${statusDigests.changeOrdersJson}::text`,
  rawRevision: sql<string>`extract(epoch from ${statusDigests.updatedAt})::text`,
};

/** Hash the stored text, JSONB representation, and full-precision timestamp. */
export function digestReviewHash({
  summaryMarkdown,
  rawOrders,
  rawRevision,
}: {
  summaryMarkdown: string;
  rawOrders: string;
  rawRevision: string;
}) {
  return createHash("sha256")
    .update(JSON.stringify([summaryMarkdown, rawOrders, rawRevision]))
    .digest("hex");
}
