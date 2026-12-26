import { and, eq, isNull, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { bouncedEmails, orgMemberships } from "@/db/schema";
import { getAppUrl } from "@/lib/app-url";
import { getResend } from "@/lib/resend/server";
import { findSurveyTarget } from "./survey-target";
import { issueSurveyToken } from "./token";

type SurveyActor = { orgId: string; userId: string; role: string };

/** Check the active workspace's team role before opening any CSAT data. */
export function isSurveyTeamRole(role: string) {
  return role === "owner" || role === "admin" || role === "member";
}

/** Deliver a project survey to the current client without reserving a response. */
export async function sendSurveyForProject(
  actor: SurveyActor,
  projectId: string,
  use: "send" | "completion" = "send",
) {
  if (!isSurveyTeamRole(actor.role)) throw new TRPCError({ code: "FORBIDDEN" });

  const target = await withRLS(actor, async (tx) => {
    const membership = await tx.query.orgMemberships.findFirst({
      where: and(
        eq(orgMemberships.orgId, actor.orgId),
        eq(orgMemberships.userId, actor.userId),
      ),
      columns: { role: true },
    });
    if (!membership || !isSurveyTeamRole(membership.role)) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }
    return findSurveyTarget(tx, { orgId: actor.orgId, projectId }, use);
  });
  if (!target) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "No active client was found for this project.",
    });
  }

  const email = target.email.trim();
  try {
    const [bounce] = await withSystemRLS((tx) =>
      tx
        .select({ id: bouncedEmails.id })
        .from(bouncedEmails)
        .where(
          and(
            eq(bouncedEmails.email, email.toLowerCase()),
            eq(bouncedEmails.bounceType, "permanent"),
            or(
              isNull(bouncedEmails.orgId),
              eq(bouncedEmails.orgId, actor.orgId),
            ),
          ),
        )
        .limit(1),
    );
    if (bounce) return { status: "suppressed" as const };

    const { orgId, clientId } = target;
    const token = issueSurveyToken({ orgId, projectId, clientId });
    const url = getAppUrl(`/csat/${token}`);
    const { error } = await getResend().emails.send({
      from:
        process.env.DEFAULT_FROM_EMAIL ??
        process.env.RESEND_FROM_EMAIL ??
        "ClientSpace <hello@clientspace.qzz.io>",
      to: email,
      subject: "How was your project experience?",
      text: `How was your experience with ${target.projectName}?\n\nRate your project and leave optional feedback:\n${url}\n\nThis link expires in 7 days.`,
    });
    if (error) throw new Error("Email provider did not accept the survey.");
    return { status: "sent" as const };
  } catch {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "The survey could not be sent. Try again later.",
    });
  }
}

/** Send after completion has committed, without turning delivery failure into a project error. */
export async function sendSurveyAfterCompletion(
  actor: SurveyActor,
  projectId: string,
) {
  try {
    await sendSurveyForProject(actor, projectId, "completion");
  } catch {
    console.warn("[csat] Completion survey could not be sent.");
  }
}
