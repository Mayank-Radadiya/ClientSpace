import crypto from "crypto";
import { getAppOrigin } from "@/lib/app-url";
import { getResend } from "@/lib/resend/server";
import { clientInviteMessage } from "./ClientInviteEmail";
import { FirstClientAddedEmail } from "./FirstClientAddedEmail";
import { pool } from "@/db/pool";

function defaultSender() {
  return (
    process.env.DEFAULT_FROM_EMAIL?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim() ||
    process.env.ONBOARDING_FROM_EMAIL?.trim() ||
    process.env.INVITE_FROM_EMAIL?.trim() ||
    "ClientSpace <hello@clientspace.qzz.io>"
  );
}

const PHYSICAL_ADDRESS = "548 Market St, PMB 72285, San Francisco, CA 94104";
// ponytail: physical address added for CAN-SPAM compliance — update if office moves
// ─── Types ────────────────────────────────────────────────────────────────────

type SendClientInviteOptions = {
  to: string;
  contactName: string;
  companyName: string;
  inviterName: string;
  inviteUrl: string;
  /** If provided, use the org's custom email domain (if verified). */
  orgId?: string;
};

type SendFirstClientAddedOptions = {
  to: string;
  clientCompanyName: string;
  clientContactName: string;
  clientEmail: string;
  /** If provided, use the org's custom email domain (if verified). */
  orgId?: string;
};

// ─── From address resolution ──────────────────────────────────────────────────

interface OrgEmailConfig {
  fromAddress: string;
  replyTo?: string;
}

/**
 * Resolve the `from:` address for an outgoing email.
 * Uses the org's verified custom domain if configured; falls back to ClientSpace default.
 */
async function resolveOrgEmailConfig(
  orgId: string | undefined,
  envEmail = defaultSender(),
): Promise<OrgEmailConfig> {
  // Ensure the default from address has a display name to prevent spam flagging
  const defaultFrom = envEmail.includes("<")
    ? envEmail
    : `ClientSpace <${envEmail}>`;

  if (!orgId) {
    return { fromAddress: defaultFrom };
  }

  try {
    // Use pool directly (bypass RLS) to fetch org config.
    // This is intentional: send.ts runs as a backend utility, not as a user.
    // withRLS would set empty JWT claims (userId "SYSTEM" is not a UUID),
    // which can cause RLS policies using auth.uid() to block the query.
    const orgRows = await pool`
      SELECT
        name,
        owner_id,
        custom_email_domain,
        custom_email_from_name,
        custom_email_verified
      FROM organizations
      WHERE id = ${orgId}
      LIMIT 1
    `;

    const org = orgRows[0] ?? null;
    if (!org) throw new Error("Workspace email configuration is missing.");

    // Fetch the owner's email for Reply-To
    const ownerRows = await pool`
      SELECT email FROM users WHERE id = ${org.owner_id} LIMIT 1
    `;
    const owner = ownerRows[0] ?? null;

    if (org.custom_email_verified && org.custom_email_domain) {
      const fromName = org.custom_email_from_name ?? org.name;
      return {
        fromAddress: `${fromName} <hello@${org.custom_email_domain}>`,
        replyTo: owner?.email,
      };
    }

    // Unverified domain — fall back to clean ClientSpace sender (no "via" — avoids spam filters)
    return {
      fromAddress: defaultFrom,
      replyTo: owner?.email,
    };
  } catch {
    console.error("[send.ts] Failed to resolve workspace email settings.");
    throw new Error("Workspace email settings are temporarily unavailable.");
  }
}

// ─── Bounce check ─────────────────────────────────────────────────────────────

/**
 * Check if an email address has previously bounced.
 * Returns true if the address has a permanent bounce record.
 */
async function hasBounced(email: string): Promise<boolean> {
  try {
    const rows = await pool`
      SELECT 1 FROM bounced_emails
      WHERE email = ${email.toLowerCase()}
        AND bounce_type = 'permanent'
      LIMIT 1
    `;
    return rows.length > 0;
  } catch {
    // Sending without checking suppression can reach a permanently bounced address.
    console.error("[send.ts] Permanent bounce lookup failed.");
    throw new Error("Recipient delivery status is temporarily unavailable.");
  }
}

// ─── Send functions ───────────────────────────────────────────────────────────

/** Send an invitation unless the recipient has a permanent bounce record. */
export async function sendClientInviteEmail(opts: SendClientInviteOptions) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  if (await hasBounced(opts.to)) {
    return "suppressed_bounce";
  }

  const { fromAddress, replyTo } = await resolveOrgEmailConfig(
    opts.orgId,
    process.env.INVITE_FROM_EMAIL?.trim() || defaultSender(),
  );

  const { error } = await getResend().emails.send({
    from: fromAddress,
    to: opts.to,
    ...(replyTo ? { replyTo } : {}),
    ...clientInviteMessage({ ...opts, physicalAddress: PHYSICAL_ADDRESS }),
  });

  if (error) {
    throw new Error(`Resend API error: ${error.message}`);
  }
  return "sent";
}

export async function sendFirstClientAddedEmail(
  opts: SendFirstClientAddedOptions,
) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const { fromAddress, replyTo } = await resolveOrgEmailConfig(opts.orgId);

  if (await hasBounced(opts.to)) {
    console.warn("[send.ts] Skipped notification for a permanent bounce.");
    return;
  }

  const { error } = await getResend().emails.send({
    from: fromAddress,
    to: opts.to,
    ...(replyTo ? { replyTo } : {}),
    subject: `${opts.clientContactName} has been added to your ClientSpace workspace`,
    headers: {
      "X-Entity-Ref-ID": crypto.randomUUID(),
    },
    react: FirstClientAddedEmail({
      clientCompanyName: opts.clientCompanyName,
      clientContactName: opts.clientContactName,
      clientEmail: opts.clientEmail,
    }),
    text: [
      `${opts.clientContactName} (${opts.clientCompanyName}) has been added to your ClientSpace workspace.`,
      ``,
      `Client details:`,
      `  Name: ${opts.clientContactName}`,
      `  Company: ${opts.clientCompanyName}`,
      `  Email: ${opts.clientEmail}`,
      ``,
      `— The ClientSpace Team`,
      getAppOrigin(),
      PHYSICAL_ADDRESS,
    ].join("\n"),
  });

  if (error) {
    throw new Error(`Resend API error: ${error.message}`);
  }
}
