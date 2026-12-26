import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { csatResponses } from "@/db/schema";
import { findSurveyTarget } from "./survey-target";
import { hashSurveyToken, verifySurveyToken } from "./token";

const feedbackSchema = z.object({
  score: z.enum(["1", "2", "3", "4", "5"]).transform(Number),
  comment: z
    .string()
    .max(1000)
    .refine((comment) => !comment.includes("\0"))
    .trim()
    .optional(),
});
const tokenUniqueConstraint = "csat_responses_token_hash_unique";

function isReplay(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && error.code === "23505") {
    return (
      "constraint_name" in error &&
      error.constraint_name === tokenUniqueConstraint
    );
  }
  return error instanceof Error && isReplay(error.cause);
}

/** Return a generic state for the link, with no project or client data. */
export async function getSurveyStatus(token: string) {
  const verified = verifySurveyToken(token);
  if (verified.status !== "valid") return verified.status;

  return withSystemRLS(async (tx) => {
    if (!(await findSurveyTarget(tx, verified.claims, "view")))
      return "unavailable";
    const [response] = await tx
      .select({ id: csatResponses.id })
      .from(csatResponses)
      .where(
        and(
          eq(csatResponses.orgId, verified.claims.orgId),
          eq(csatResponses.tokenHash, hashSurveyToken(token)),
        ),
      )
      .limit(1);
    return response ? "already-submitted" : "ready";
  });
}

/** Validate and insert once, treating a conflict on the token hash as a replay. */
export async function submitSurvey(token: string, feedback: unknown) {
  const verified = verifySurveyToken(token);
  if (verified.status !== "valid") return verified.status;

  const input = feedbackSchema.safeParse(feedback);
  if (!input.success) return "invalid-input";

  const { orgId, projectId, clientId, exp } = verified.claims;
  try {
    return await withSystemRLS(async (tx) => {
      if (!(await findSurveyTarget(tx, verified.claims, "submit")))
        return "unavailable";

      const expiresAt = new Date(exp * 1000);
      const submittedAt = new Date();
      if (submittedAt >= expiresAt) return "expired";

      await tx.insert(csatResponses).values({
        orgId,
        projectId,
        clientId,
        score: input.data.score,
        comment: input.data.comment || null,
        tokenHash: hashSurveyToken(token),
        expiresAt,
        submittedAt,
      });
      return "submitted";
    });
  } catch (error) {
    if (isReplay(error)) return "already-submitted";
    throw error;
  }
}
