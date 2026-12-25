"use server";

import { createHash, randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { contracts } from "@/db/schema";
import { inngest } from "@/inngest/client";
import {
  createContractSignatureHash,
  createDocumentSnapshot,
  normalizeSignerEmail,
  SIGNING_HASH_VERSION,
} from "@/lib/contracts/signing-hash";
import {
  hashSigningToken,
  signingTokenSchema,
} from "@/lib/contracts/signing-token";
import {
  decodeSignaturePng,
  MAX_SIGNATURE_DATA_URL_LENGTH,
} from "@/lib/contracts/signature-png";
import { contractSignRateLimit, RATE_LIMIT_ERROR } from "@/lib/rateLimit";
import { createAdminClient } from "@/lib/supabase/admin";

const inputSchema = z.object({
  token: signingTokenSchema,
  contractId: z.uuid(),
  signerName: z.string().trim().min(1).max(200),
  signerEmail: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email())
    .transform(normalizeSignerEmail),
  signatureDataUrl: z.string().max(MAX_SIGNATURE_DATA_URL_LENGTH).optional(),
  tabMode: z.enum(["type", "draw"]),
});

/** Record one signature against the document associated with this signing link. */
export async function signContractAction(input: unknown): Promise<void> {
  const requestHeaders = await headers();
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const { success } = await contractSignRateLimit.limit(ip || "unknown");
  if (!success) throw new Error(RATE_LIMIT_ERROR);

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success)
    throw new Error("Invalid signing details or signature image.");
  const {
    token,
    contractId,
    signerName,
    signerEmail,
    signatureDataUrl,
    tabMode,
  } = parsed.data;
  const png =
    tabMode === "draw" && signatureDataUrl
      ? decodeSignaturePng(signatureDataUrl)
      : null;
  if (tabMode === "draw" && !png)
    throw new Error("Drawn signatures must be valid PNG images up to 512 KiB.");

  const tokenHash = hashSigningToken(token);
  const lookup = and(
    eq(contracts.id, contractId),
    eq(contracts.signingToken, tokenHash),
  );
  const orgId = await withSystemRLS(async (tx) => {
    const contract = await tx.query.contracts.findFirst({
      where: lookup,
      columns: {
        orgId: true,
        title: true,
        bodyHtml: true,
        bodyPlainText: true,
        documentSnapshot: true,
        status: true,
        signingTokenExpiresAt: true,
      },
    });
    if (!contract) throw new Error("Invalid signing link.");
    if (contract.status === "signed" || contract.status === "declined") {
      throw new Error("This contract has already been completed.");
    }
    if (contract.status !== "sent" && contract.status !== "viewed") {
      throw new Error("This signing link is no longer active.");
    }

    const signedAt = new Date();
    if (
      !contract.signingTokenExpiresAt ||
      contract.signingTokenExpiresAt <= signedAt
    ) {
      throw new Error("This signing link has expired.");
    }

    const documentSnapshot =
      contract.documentSnapshot ?? createDocumentSnapshot(contract);
    const signatureHash = createContractSignatureHash({
      contractId,
      documentSnapshot,
      signerName,
      signerEmail,
      signedAt,
    });
    const signatureImageKey = png
      ? `${contract.orgId}/${contractId}/${randomUUID()}.png`
      : null;

    const [signed] = await tx
      .update(contracts)
      .set({
        status: "signed",
        signerName,
        signerEmail,
        signatureImageUrl: signatureImageKey,
        documentSnapshot,
        signingHashVersion: SIGNING_HASH_VERSION,
        signatureHash,
        signerIp: ip ? createHash("sha256").update(ip).digest("hex") : null,
        signerUserAgent:
          requestHeaders.get("user-agent")?.slice(0, 1024) ?? null,
        signedAt,
        updatedAt: signedAt,
      })
      .where(
        and(
          lookup,
          inArray(contracts.status, ["sent", "viewed"]),
          gt(contracts.signingTokenExpiresAt, sql`clock_timestamp()`),
        ),
      )
      .returning({ id: contracts.id });
    if (!signed)
      throw new Error(
        "This signing link was already used or is no longer active.",
      );

    // The conditional write gives one request the right to upload. A storage error rolls it back.
    if (png && signatureImageKey) {
      const { error } = await createAdminClient()
        .storage.from("signatures")
        .upload(signatureImageKey, png, {
          contentType: "image/png",
          cacheControl: "0",
          upsert: false,
        });
      if (error)
        throw new Error("Failed to upload the signature. Please try again.");
    }

    return contract.orgId;
  });

  await inngest.send({ name: "contracts/signed", data: { contractId, orgId } });
  redirect(`/sign/${token}/success`);
}
