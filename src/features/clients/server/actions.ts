"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { Ratelimit } from "@upstash/ratelimit";
import { z } from "zod";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { clients, invitations } from "@/db/schema";
import { getSessionContext } from "@/lib/auth/session";
import { getClientIp } from "@/lib/auth/client-ip";
import { getClientInviteUrl } from "@/lib/app-url";
import { sendClientInviteEmail } from "@/emails/send";
import { setActiveOrg } from "@/lib/auth/orgSwitcher";
import { inviteRateLimitRedis, RATE_LIMIT_ERROR } from "@/lib/rateLimit";
import {
  checkSharedRateLimit,
  RATE_LIMIT_UNAVAILABLE,
} from "@/lib/rate-limit-availability";
import { getMutationRateLimiter, getRedis } from "@/lib/redis";
import {
  inviteClientSchema,
  acceptInviteSignUpSchema,
  acceptInviteSignInSchema,
  type AcceptInviteSignUpInput,
  type AcceptInviteSignInInput,
} from "../schemas";
import {
  CLIENT_INVITE_LEASE_SECONDS,
  reserveInvitationByToken,
  type ClientInvitationReservation,
} from "./queries";
import { createClient } from "@/lib/supabase/server";
import { orgMemberships, organizations } from "@/db/schema";
import { redirect } from "next/navigation";
import { pool } from "@/db/pool";

async function rollbackInvitationToPending(
  invitation: ClientInvitationReservation,
) {
  try {
    await pool`
      UPDATE invitations
      SET status = 'pending', reserved_at = NULL
      WHERE id = ${invitation.id}
        AND org_id = ${invitation.orgId}
        AND xmin::text = ${invitation.reservationVersion}
        AND status = 'in_use'
        AND accepted_at IS NULL
        AND expires_at > now()
    `;
  } catch (rollbackError) {
    console.error(
      "[rollbackInvitationToPending] Failed to rollback invitation:",
      rollbackError,
    );
  }
}

// The caller has verified the invite token and authenticated the invited email.
async function acceptReservedClientInvitation(
  invitation: ClientInvitationReservation,
  token: string,
  userId: string,
) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await withSystemRLS(async (tx) => {
    const [reservation] = await tx
      .update(invitations)
      .set({ status: "accepted", acceptedAt: new Date(), reservedAt: null })
      .where(
        and(
          eq(invitations.id, invitation.id),
          eq(invitations.orgId, invitation.orgId),
          eq(invitations.clientId, invitation.clientId),
          eq(invitations.email, invitation.email),
          eq(invitations.tokenHash, tokenHash),
          eq(invitations.type, "client"),
          eq(invitations.status, "in_use"),
          sql`${invitations}.xmin::text = ${invitation.reservationVersion}`,
          isNull(invitations.acceptedAt),
          sql`${invitations.expiresAt} > now()`,
          sql`${invitations.reservedAt} > now() - ${CLIENT_INVITE_LEASE_SECONDS} * interval '1 second'`,
        ),
      )
      .returning({ id: invitations.id });
    if (!reservation) throw new Error("INVITATION_UNAVAILABLE");

    const [client] = await tx
      .update(clients)
      .set({ userId })
      .where(
        and(
          eq(clients.id, invitation.clientId),
          eq(clients.orgId, invitation.orgId),
          sql`lower(${clients.email}) = lower(${invitation.email})`,
          or(isNull(clients.userId), eq(clients.userId, userId)),
        ),
      )
      .returning({ id: clients.id });
    if (!client) throw new Error("CLIENT_ALREADY_LINKED");

    await tx
      .insert(orgMemberships)
      .values({ userId, orgId: invitation.orgId, role: "client" })
      .onConflictDoNothing({
        target: [orgMemberships.userId, orgMemberships.orgId],
      });
  });
}

type InviteActionError = {
  error: string | Record<string, string[]>;
  pendingInviteId?: string;
};

// A delivery outcome means the invitation was saved before email was attempted.
type InviteDelivery =
  | { delivery: "sent" }
  | { delivery: "suppressed_bounce" | "not_sent"; warning: string };

export type InviteActionResult = InviteDelivery | InviteActionError;
type InviteRecipient = Omit<
  Parameters<typeof sendClientInviteEmail>[0],
  "inviteUrl"
>;

async function getRequestMetadata() {
  const requestHeaders = await headers();
  return {
    ip: getClientIp(requestHeaders) ?? "unknown",
    userAgent: requestHeaders.get("user-agent") || "unknown",
  };
}

function logClientInviteAccepted(event: {
  method: "signup" | "signin";
  invitationId: string;
  orgId: string;
  clientId: string;
  userId: string;
  ip: string;
  userAgent: string;
}) {
  const sanitizedIp = event.ip.slice(0, 128);
  const sanitizedUserAgent = event.userAgent.slice(0, 512);

  console.info("[AUDIT] client_invite_accepted", {
    ...event,
    ip: sanitizedIp,
    userAgent: sanitizedUserAgent,
    timestamp: new Date().toISOString(),
  });
}

async function deliverClientInvite(
  inviteUrl: string | null,
  recipient: InviteRecipient,
): Promise<InviteDelivery> {
  if (!inviteUrl) {
    return {
      delivery: "not_sent",
      warning:
        "Invitation saved, but the email was not sent. Ask your workspace administrator to check the app URL configuration.",
    };
  }

  try {
    const delivery = await sendClientInviteEmail({
      ...recipient,
      inviteUrl,
    });
    if (delivery === "suppressed_bounce") {
      return {
        delivery,
        warning:
          "Invitation email was not sent because this address previously bounced. Ask your client to confirm their email address. Inviting a new address creates a separate client record.",
      };
    }
    return { delivery };
  } catch {
    console.error("[deliverClientInvite] Email delivery failed");
    return {
      delivery: "not_sent",
      warning:
        "Invitation saved, but the email could not be sent. Contact your workspace administrator for help.",
    };
  }
}

/** Create an invitation using the organization’s existing client record when available. */
export async function inviteClientAction(
  rawInput: unknown,
): Promise<InviteActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { error: "Unauthorized." };
  }

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only admins can invite clients." };
  }

  const parsed = inviteClientSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      error: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const quota = await getMutationRateLimiter().limit(ctx.userId);
    if (!quota.success) return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const email = parsed.data.email.toLowerCase();
  let { companyName, contactName } = parsed.data;
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

  let inviterName = "ClientSpace";

  try {
    const pendingInviteId = await withRLS(ctx, async (tx) => {
      const org = await tx.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: { name: true },
      });
      if (org) {
        inviterName = org.name;
      }

      const existingClient = await tx.query.clients.findFirst({
        where: and(eq(clients.orgId, ctx.orgId), eq(clients.email, email)),
      });

      let clientId = existingClient?.id;

      if (existingClient) {
        companyName = existingClient.companyName ?? inviterName;
        contactName = existingClient.contactName ?? "there";

        const pendingInvite = await tx.query.invitations.findFirst({
          where: and(
            eq(invitations.clientId, existingClient.id),
            eq(invitations.orgId, ctx.orgId),
            sql`lower(${invitations.email}) = ${email}`,
            eq(invitations.type, "client"),
            inArray(invitations.status, ["pending", "in_use"]),
            gt(invitations.expiresAt, new Date()),
          ),
          columns: { id: true },
          orderBy: (invitation, { desc }) => [desc(invitation.createdAt)],
        });

        if (pendingInvite) {
          return pendingInvite.id;
        }
      } else {
        const [newClient] = await tx
          .insert(clients)
          .values({
            orgId: ctx.orgId,
            email,
            companyName,
            contactName,
            userId: null,
            status: "active",
          })
          .returning({ id: clients.id });

        if (!newClient) {
          throw new Error("CLIENT_INSERT_FAILED");
        }

        clientId = newClient.id;
      }

      await tx.insert(invitations).values({
        orgId: ctx.orgId,
        clientId: clientId!,
        email,
        type: "client",
        tokenHash,
        status: "pending",
        expiresAt,
      });
    });
    if (pendingInviteId) {
      return {
        error: "A pending invitation already exists for this client.",
        pendingInviteId,
      };
    }
  } catch (err) {
    console.error("[inviteClientAction] Transaction failed:", err);
    return { error: "Database error. Please try again." };
  }

  revalidatePath("/clients");

  return deliverClientInvite(getClientInviteUrl(rawToken), {
    to: email,
    contactName,
    companyName,
    inviterName,
    orgId: ctx.orgId,
  });
}

/** Refresh a pending invitation and report its email delivery outcome. */
export async function resendInviteAction(
  rawInvitationId: unknown,
): Promise<InviteActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Unauthorized." };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only admins can resend invitations." };
  }

  const parsedId = z.uuid().safeParse(rawInvitationId);
  if (!parsedId.success) return { error: "Invitation not found." };
  const invitationId = parsedId.data;

  try {
    if (!(await inviteRateLimitRedis(`resend:${ctx.orgId}:${invitationId}`))) {
      return { error: RATE_LIMIT_ERROR };
    }
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const rawToken = randomBytes(32).toString("hex");
  const inviteUrl = getClientInviteUrl(rawToken);
  if (!inviteUrl) return { error: "Check the app URL before resending." };

  try {
    // The recipient-only update policy cannot rotate an invitation for an admin.
    const recipient = await withSystemRLS<InviteRecipient | { error: string }>(
      async (tx) => {
        const [admin] = await tx
          .select({ userId: orgMemberships.userId })
          .from(orgMemberships)
          .where(
            and(
              eq(orgMemberships.orgId, ctx.orgId),
              eq(orgMemberships.userId, ctx.userId),
              inArray(orgMemberships.role, ["owner", "admin"]),
            ),
          )
          .for("share");

        if (!admin) return { error: "Only admins can resend invitations." };

        const invitation = await tx.query.invitations.findFirst({
          where: and(
            eq(invitations.id, invitationId),
            eq(invitations.orgId, ctx.orgId),
            eq(invitations.type, "client"),
          ),
          columns: { email: true, status: true, tokenHash: true },
          with: {
            client: {
              columns: {
                orgId: true,
                email: true,
                contactName: true,
                companyName: true,
              },
            },
            organization: { columns: { name: true } },
          },
        });
        if (
          !invitation ||
          invitation.client?.orgId !== ctx.orgId ||
          invitation.client.email.toLowerCase() !==
            invitation.email.toLowerCase()
        ) {
          return { error: "Invitation not found." };
        }
        if (invitation.status !== "pending" && invitation.status !== "in_use") {
          return { error: "Only pending invitations can be resent." };
        }

        const [updated] = await tx
          .update(invitations)
          .set({
            status: "pending",
            reservedAt: null,
            tokenHash: createHash("sha256").update(rawToken).digest("hex"),
            expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
          })
          .where(
            and(
              eq(invitations.id, invitationId),
              eq(invitations.orgId, ctx.orgId),
              eq(invitations.type, "client"),
              isNull(invitations.acceptedAt),
              or(
                eq(invitations.status, "pending"),
                and(
                  eq(invitations.status, "in_use"),
                  sql`${invitations.expiresAt} > now()`,
                  or(
                    isNull(invitations.reservedAt),
                    sql`${invitations.reservedAt} <= now() - ${CLIENT_INVITE_LEASE_SECONDS} * interval '1 second'`,
                  ),
                ),
              ),
              eq(invitations.tokenHash, invitation.tokenHash),
            ),
          )
          .returning({ id: invitations.id });
        if (!updated) return { error: "The invitation changed. Try again." };

        return {
          to: invitation.email,
          contactName: invitation.client.contactName ?? "Client",
          companyName: invitation.client.companyName ?? "Company",
          inviterName: invitation.organization?.name ?? "ClientSpace",
          orgId: ctx.orgId,
        };
      },
    );

    if ("error" in recipient) return recipient;
    revalidatePath("/clients");
    return deliverClientInvite(inviteUrl, recipient);
  } catch (err) {
    console.error("[resendInviteAction] Failed:", err);
    return { error: "Failed to resend invitation. Please try again." };
  }
}

/** Revoke a pending invitation in the active organization. */
export async function revokeInviteAction(
  rawInvitationId: unknown,
): Promise<{ success: true } | InviteActionError> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Unauthorized." };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only admins can revoke invitations." };
  }

  const parsedId = z.uuid().safeParse(rawInvitationId);
  if (!parsedId.success) return { error: "Invitation not found." };
  const invitationId = parsedId.data;

  try {
    return await withRLS(ctx, async (tx) => {
      const invitation = await tx.query.invitations.findFirst({
        where: and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, ctx.orgId),
        ),
        columns: { id: true, status: true },
      });

      if (!invitation) return { error: "Invitation not found." };
      if (invitation.status !== "pending") {
        return { error: "Only pending invitations can be revoked." };
      }

      const [revoked] = await tx
        .update(invitations)
        .set({ status: "revoked" })
        .where(
          and(
            eq(invitations.id, invitationId),
            eq(invitations.orgId, ctx.orgId),
            eq(invitations.status, "pending"),
          ),
        )
        .returning({ id: invitations.id });

      if (!revoked)
        return { error: "Only pending invitations can be revoked." };
      return { success: true };
    });
  } catch (err) {
    console.error("[revokeInviteAction] Failed:", err);
    return { error: "Failed to revoke invitation. Please try again." };
  }
}

// ─── Accept Invite Actions ───────────────────────────────────────────────────

export type AcceptInviteResult = {
  success?: boolean;
  error?: string;
  fieldErrors?: Partial<
    Record<
      keyof AcceptInviteSignUpInput | keyof AcceptInviteSignInInput,
      string[]
    >
  >;
};

const CONFIRM_INVITE_EMAIL =
  "Confirm your email, then return to this invitation and sign in on the Sign In tab.";

async function checkInviteAcceptanceQuota(email: string, ip: string) {
  try {
    // Stop throttled sources before they consume another person's shared quota.
    const allowed =
      (await inviteRateLimitRedis(`${email}:${ip}`)) &&
      (await checkSharedRateLimit(
        () =>
          new Ratelimit({
            redis: getRedis(),
            limiter: Ratelimit.slidingWindow(30, "3600 s"),
            prefix: "ratelimit:client-invite-email",
          }),
        email.toLowerCase(),
      ));
    return allowed ? null : RATE_LIMIT_ERROR;
  } catch {
    return RATE_LIMIT_UNAVAILABLE;
  }
}

/**
 * Accept client invitation by creating a new account (sign up flow)
 */
export async function acceptInviteSignUpAction(
  _prevState: AcceptInviteResult,
  formData: FormData,
): Promise<AcceptInviteResult> {
  const requestMeta = await getRequestMetadata();
  const parsed = acceptInviteSignUpSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors as Partial<
        Record<keyof AcceptInviteSignUpInput, string[]>
      >,
    };
  }

  const { token, email, name, password } = parsed.data;

  const quotaError = await checkInviteAcceptanceQuota(email, requestMeta.ip);
  if (quotaError) return { error: quotaError };

  // 1. Validate invitation
  const invitation = await reserveInvitationByToken(token, email);
  if (!invitation) {
    return {
      error:
        "Invalid or expired invitation link. Please contact the organization for a new invitation.",
    };
  }

  let accepted = false;
  try {
    if (invitation.email.toLowerCase() !== email.toLowerCase()) {
      return { error: "Email address does not match the invitation." };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });

    if (error) {
      if (
        error.code === "email_exists" ||
        error.code === "user_already_exists"
      ) {
        return {
          error:
            "Use the Sign In tab or reset your password at /forgot-password.",
        };
      }
      return {
        error: "Failed to create account. Please try again or contact support.",
      };
    }

    const user = data.session?.user;
    if (!user?.email_confirmed_at) return { error: CONFIRM_INVITE_EMAIL };
    if (user.email?.toLowerCase() !== invitation.email.toLowerCase()) {
      await supabase.auth.signOut();
      return {
        error:
          "Authentication email mismatch. Please contact support for assistance.",
      };
    }
    const userId = user.id;

    // The auth trigger may already have created this profile.
    await pool`
      INSERT INTO users (id, email, name)
      VALUES (${userId}, ${email}, ${name})
      ON CONFLICT (id) DO NOTHING
    `;
    const [profile] = await pool`
      SELECT id FROM users WHERE id = ${userId} LIMIT 1
    `;
    if (!profile) {
      return {
        error:
          "Failed to create user profile. Please try again or contact support.",
      };
    }

    await acceptReservedClientInvitation(invitation, token, userId);
    accepted = true;
    await setActiveOrg(invitation.orgId);
    logClientInviteAccepted({
      method: "signup",
      invitationId: invitation.id,
      orgId: invitation.orgId,
      clientId: invitation.clientId,
      userId,
      ip: requestMeta.ip,
      userAgent: requestMeta.userAgent,
    });
    revalidatePath("/portal");
    return redirect("/portal");
  } catch (error) {
    // Next.js throws on redirect after the invitation has been committed.
    if (accepted) throw error;
    return inviteAcceptanceError(error);
  } finally {
    if (!accepted) await rollbackInvitationToPending(invitation);
  }
}

/**
 * Accept client invitation by signing in with existing account
 */
export async function acceptInviteSignInAction(
  _prevState: AcceptInviteResult,
  formData: FormData,
): Promise<AcceptInviteResult> {
  const requestMeta = await getRequestMetadata();
  const parsed = acceptInviteSignInSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors as Partial<
        Record<keyof AcceptInviteSignInInput, string[]>
      >,
    };
  }

  const { token, email, password } = parsed.data;

  const quotaError = await checkInviteAcceptanceQuota(email, requestMeta.ip);
  if (quotaError) return { error: quotaError };

  // 1. Validate invitation
  const invitation = await reserveInvitationByToken(token, email);
  if (!invitation) {
    return {
      error:
        "Invalid or expired invitation link. Please contact the organization for a new invitation.",
    };
  }

  let accepted = false;
  try {
    if (invitation.email.toLowerCase() !== email.toLowerCase()) {
      return { error: "Email address does not match the invitation." };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    const user = data.user;
    if (error || !user) {
      if (error?.code === "email_not_confirmed")
        return { error: CONFIRM_INVITE_EMAIL };
      if (
        error?.code === "invalid_credentials" ||
        error?.message === "Invalid login credentials"
      ) {
        return {
          error:
            "Invalid password. Try again on the Sign In tab or reset your password at /forgot-password.",
        };
      }
      if (error) console.error("[clientInvite] Sign-in failed:", error);
      return { error: "Failed to sign in. Please try again." };
    }

    if (!user.email_confirmed_at) return { error: CONFIRM_INVITE_EMAIL };
    if (user.email?.toLowerCase() !== invitation.email.toLowerCase()) {
      await supabase.auth.signOut();
      return {
        error:
          "Authentication email mismatch. Please contact support for assistance.",
      };
    }

    await acceptReservedClientInvitation(invitation, token, user.id);
    accepted = true;
    await setActiveOrg(invitation.orgId);
    logClientInviteAccepted({
      method: "signin",
      invitationId: invitation.id,
      orgId: invitation.orgId,
      clientId: invitation.clientId,
      userId: user.id,
      ip: requestMeta.ip,
      userAgent: requestMeta.userAgent,
    });
    revalidatePath("/portal");
    return redirect("/portal");
  } catch (error) {
    if (accepted) throw error;
    return inviteAcceptanceError(error);
  } finally {
    if (!accepted) await rollbackInvitationToPending(invitation);
  }
}

function inviteAcceptanceError(error: unknown): AcceptInviteResult {
  if (error instanceof Error && error.message === "CLIENT_ALREADY_LINKED") {
    return {
      error:
        "This client is already linked to another account. Please contact the organization for assistance.",
    };
  }

  console.error("[clientInvite] Acceptance failed:", error);
  return {
    error:
      "Failed to complete invitation acceptance. Please try again or contact support.",
  };
}
