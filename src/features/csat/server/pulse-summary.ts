import { and, asc, between, count, eq, sql } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, csatResponses, projects } from "@/db/schema";
import type { SessionContext } from "@/db/rls";

const ratings = [1, 2, 3, 4, 5] as const;

/** Summarize scored responses and list one page from the active workspace. */
export async function getPulseSummary(
  actor: SessionContext,
  { page, pageSize }: { page: number; pageSize: number },
) {
  const responses = csatResponses;
  const scope = and(
    eq(responses.orgId, actor.orgId),
    between(responses.score, 1, 5),
  );

  return withRLS(actor, async (tx) => {
    const groups = await tx
      .select({ score: responses.score, count: count() })
      .from(responses)
      .where(scope)
      .groupBy(responses.score);
    const counts = new Map(groups.map((group) => [group.score, group.count]));
    const distribution = ratings.map((score) => ({
      score,
      count: counts.get(score) ?? 0,
    }));
    const responseCount = distribution.reduce(
      (total, rating) => total + rating.count,
      0,
    );
    const scoreTotal = distribution.reduce(
      (total, rating) => total + rating.score * rating.count,
      0,
    );
    const buckets = {
      detractors: (counts.get(1) ?? 0) + (counts.get(2) ?? 0),
      passives: counts.get(3) ?? 0,
      promoters: (counts.get(4) ?? 0) + (counts.get(5) ?? 0),
    };

    const recent = await tx
      .select({
        id: responses.id,
        score: responses.score,
        comment: sql<
          string | null
        >`coalesce(${responses.comment}, ${responses.feedback})`,
        submittedAt:
          sql`coalesce(${responses.submittedAt}, ${responses.createdAt})`.mapWith(
            responses.createdAt,
          ),
        projectLabel: projects.name,
        clientLabel: sql<
          string | null
        >`coalesce(${clients.companyName}, ${clients.contactName})`,
      })
      .from(responses)
      .leftJoin(
        projects,
        and(
          eq(projects.id, responses.projectId),
          eq(projects.orgId, responses.orgId),
        ),
      )
      .leftJoin(
        clients,
        and(
          eq(clients.id, responses.clientId),
          eq(clients.orgId, responses.orgId),
        ),
      )
      .where(scope)
      .orderBy(
        sql`coalesce(${responses.submittedAt}, ${responses.createdAt}) desc`,
        asc(responses.id),
      )
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);

    return {
      averageScore: responseCount ? scoreTotal / responseCount : null,
      responseCount,
      distribution,
      buckets,
      recentResponses: recent.slice(0, pageSize),
      hasMore: recent.length > pageSize,
    };
  });
}
