"use server";

import { getClientIp } from "@/lib/auth/client-ip";

import { checkSharedRateLimit } from "@/lib/rate-limit-availability";

import { createHash, randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { activityLogs, contracts } from "@/db/schema";
import { dispatchSignedContractProcessing } from "@/features/contracts/server/dispatchSignedContractProcessing";
import {
  canonicalSigningSnapshot,
  signingDocumentRelations,
} from "@/lib/contracts/contract-document";
import {
  createContractSignatureHash,
  normalizeSignerEmail,
  SIGNING_HASH_VERSION,
  readDocumentSnapshot,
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
  const ip = getClientIp(requestHeaders);
  const success = await checkSharedRateLimit(
    contractSignRateLimit,
    ip ?? "unknown",
  );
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
    throw new Error(
      "Drawn signatures must have visible ink and use a valid PNG up to 512 KiB.",
    );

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
        projectId: true,
        bodyHtml: true,
        documentSnapshot: true,
        status: true,
        signingTokenExpiresAt: true,
      },
      with: {
        client: {
          columns: {
            ...signingDocumentRelations.client.columns,
            userId: true,
            orgId: true,
          },
        },
        project: {
          columns: { ...signingDocumentRelations.project.columns, orgId: true },
        },
        organization: {
          columns: {
            ...signingDocumentRelations.organization.columns,
            ownerId: true,
          },
        },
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

    const documentSnapshot = canonicalSigningSnapshot(contract);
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
          contract.documentSnapshot === null
            ? isNull(contracts.documentSnapshot)
            : eq(contracts.documentSnapshot, contract.documentSnapshot),
        ),
      )
      .returning({ id: contracts.id });
    if (!signed)
      throw new Error(
        "This signing link was already used or is no longer active.",
      );

    const client =
      contract.client?.orgId === contract.orgId ? contract.client : null;
    // Public signers may lack a user profile. Store the workspace owner as
    // the recording account in that case and show the signer from metadata.
    await tx.insert(activityLogs).values({
      orgId: contract.orgId,
      projectId:
        contract.project?.orgId === contract.orgId ? contract.projectId : null,
      actorId: client?.userId ?? contract.organization.ownerId,
      eventType: "contract_signed",
      metadata: {
        event: "contract.signed",
        contractTitle: readDocumentSnapshot(documentSnapshot).title,
        clientName: signerName,
      },
    });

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

  try {
    revalidateTag(`org-${orgId}-activity`, "max");
  } catch {
    console.error(
      "Could not invalidate the activity cache after contract signing",
    );
  }

  await dispatchSignedContractProcessing(contractId, orgId);
  redirect(`/sign/${token}/success`);
}
