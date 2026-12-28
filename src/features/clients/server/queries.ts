import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { tokenValidationRateLimitRedis } from "@/lib/rateLimit";
import { pool } from "@/db/pool";

export const CLIENT_INVITE_LEASE_SECONDS = 5 * 60;

export type InvitationWithDetails = {
  id: string;
  email: string;
  clientId: string;
  orgId: string;
  status: "pending" | "in_use" | "accepted" | "expired" | "revoked";
  expiresAt: Date;
  acceptedAt: Date | null;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  client: {
    id: string;
    companyName: string | null;
    contactName: string | null;
    email: string;
  };
};

async function getRequestIp() {
  const requestHeaders = await headers();
  return (
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip")?.trim() ||
    requestHeaders.get("cf-connecting-ip")?.trim() ||
    "unknown"
  );
}

async function allowInvitationLookup(ip: string) {
  try {
    return await tokenValidationRateLimitRedis(ip);
  } catch {
    return false;
  }
}

/**
 * Fetches a valid invitation by raw token (hashes it first).
 * Returns null if token is invalid, expired, or already accepted.
 * Rate limited by IP address to prevent brute-force attacks.
 */
export async function getInvitationByToken(
  rawToken: string,
): Promise<InvitationWithDetails | null> {
  // Rate limit by IP address (10 attempts per hour)
  const ip = await getRequestIp();

  if (!(await allowInvitationLookup(ip))) return null;

  // Hash the raw token to match stored tokenHash
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  try {
    const result = await pool`
      SELECT
        i.id,
        i.email,
        i.client_id,
        i.org_id,
        i.status,
        i.expires_at,
        i.accepted_at,
        o.id AS organization_id,
        o.name AS organization_name,
        o.slug AS organization_slug,
        c.id AS client_id_,
        c.company_name AS client_company_name,
        c.contact_name AS client_contact_name,
        c.email AS client_email
      FROM invitations i
      INNER JOIN organizations o ON i.org_id = o.id
      INNER JOIN clients c ON i.client_id = c.id
        AND c.org_id = i.org_id
        AND lower(c.email) = lower(i.email)
      WHERE i.token_hash = ${tokenHash}
        AND i.type = 'client'
        AND (
          i.status = 'pending'
          OR (
            i.status = 'in_use'
            AND (i.reserved_at IS NULL OR i.reserved_at <= now() - ${CLIENT_INVITE_LEASE_SECONDS} * interval '1 second')
          )
        )
        AND i.accepted_at IS NULL
        AND i.expires_at > now()
      LIMIT 1
    `;

    const row = result[0];
    if (!row) {
      return null;
    }

    const invitation: InvitationWithDetails = {
      id: row.id,
      email: row.email,
      clientId: row.client_id,
      orgId: row.org_id,
      status: row.status,
      expiresAt: row.expires_at,
      acceptedAt: row.accepted_at,
      organization: {
        id: row.organization_id,
        name: row.organization_name,
        slug: row.organization_slug,
      },
      client: {
        id: row.client_id_,
        companyName: row.client_company_name,
        contactName: row.client_contact_name,
        email: row.client_email,
      },
    };

    return invitation;
  } catch (error) {
    console.error("[getInvitationByToken] Query failed:", error);
    return null;
  }
}

export type ClientInvitationReservation = Pick<
  InvitationWithDetails,
  "id" | "email" | "clientId" | "orgId"
> & { reservationVersion: string };

/** Reserves an unexpired client invitation whose tenant and email match its client. */
export async function reserveInvitationByToken(
  rawToken: string,
  email: string,
): Promise<ClientInvitationReservation | null> {
  const ip = await getRequestIp();

  if (!(await allowInvitationLookup(ip))) {
    return null;
  }

  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  try {
    // The row version ties follow-up writes to this exact reservation.
    const [reservation] = await pool<ClientInvitationReservation[]>`
      WITH eligible AS (
        SELECT invitation.id
        FROM invitations AS invitation
        JOIN clients AS client
          ON client.id = invitation.client_id
          AND client.org_id = invitation.org_id
          AND lower(client.email) = lower(invitation.email)
        WHERE invitation.token_hash = ${tokenHash}
          AND lower(invitation.email) = lower(${email})
          AND invitation.type = 'client'
          AND (
            invitation.status = 'pending'
            OR (
              invitation.status = 'in_use'
              AND (
                invitation.reserved_at IS NULL
                OR invitation.reserved_at <= now() - ${CLIENT_INVITE_LEASE_SECONDS} * interval '1 second'
              )
            )
          )
          AND invitation.accepted_at IS NULL
          AND invitation.expires_at > now()
        FOR UPDATE OF invitation NOWAIT
      )
      UPDATE invitations AS invitation
      SET status = 'in_use', reserved_at = now()
      FROM eligible
      WHERE invitation.id = eligible.id
      RETURNING invitation.id, invitation.email,
        invitation.org_id AS "orgId", invitation.client_id AS "clientId",
        invitation.xmin::text AS "reservationVersion"
    `;
    return reservation ?? null;
  } catch (error) {
    console.warn("[reserveInvitationByToken] Token lock failed:", error);
    return null;
  }
}
