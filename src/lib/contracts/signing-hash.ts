import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const snapshotSchema = z.object({
  title: z.string(),
  bodyHtml: z.string(),
  bodyPlainText: z.string(),
  canonical: z.literal(true).optional(),
});

export function createDocumentSnapshot(
  document: z.infer<typeof snapshotSchema>,
): string {
  return JSON.stringify(snapshotSchema.parse(document));
}

export function readDocumentSnapshot(snapshot: string) {
  return snapshotSchema.parse(JSON.parse(snapshot));
}

export const SIGNING_HASH_VERSION = "v2";

export type SignatureIntegrity =
  | "verified"
  | "tampered"
  | "legacy_unverifiable";

type SigningEvidence = {
  contractId: string;
  documentSnapshot: string;
  signerName: string;
  signerEmail: string;
  signedAt: Date;
};

export function normalizeSignerEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createContractSignatureHash(evidence: SigningEvidence): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        version: SIGNING_HASH_VERSION,
        contractId: evidence.contractId,
        documentSnapshot: evidence.documentSnapshot,
        signerName: evidence.signerName,
        signerEmail: normalizeSignerEmail(evidence.signerEmail),
        signedAt: evidence.signedAt.toISOString(),
      }),
    )
    .digest("hex");
}

export function verifyContractSignatureHash(record: {
  contractId: string;
  signingHashVersion: string | null;
  signatureHash: string | null;
  documentSnapshot: string | null;
  signerName: string | null;
  signerEmail: string | null;
  signedAt: Date | null;
}): SignatureIntegrity {
  const {
    contractId,
    signingHashVersion,
    signatureHash,
    documentSnapshot,
    signerName,
    signerEmail,
    signedAt,
  } = record;
  if (signingHashVersion !== SIGNING_HASH_VERSION) return "legacy_unverifiable";
  if (
    !documentSnapshot ||
    !signatureHash ||
    !/^[a-f0-9]{64}$/.test(signatureHash) ||
    !signerName ||
    !signerEmail ||
    !signedAt ||
    Number.isNaN(signedAt.getTime())
  ) {
    return "tampered";
  }

  const expected = createContractSignatureHash({
    contractId,
    documentSnapshot,
    signerName,
    signerEmail,
    signedAt,
  });
  return timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(signatureHash, "hex"),
  )
    ? "verified"
    : "tampered";
}
