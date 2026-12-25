import { describe, expect, it } from "vitest";
import {
  createContractSignatureHash,
  createDocumentSnapshot,
  verifyContractSignatureHash,
} from "./signing-hash";

const documentSnapshot = createDocumentSnapshot({
  title: "Design contract",
  bodyHtml: "<p>Agreed scope</p>",
  bodyPlainText: "Agreed scope",
});
const evidence = {
  contractId: "contract-id",
  documentSnapshot,
  signerName: "Sam Tester",
  signerEmail: "sam@example.test",
  signedAt: new Date("2026-09-01T12:22:43.123Z"),
};
const signed = {
  ...evidence,
  signingHashVersion: "v2",
  signatureHash: createContractSignatureHash(evidence),
};

describe("contract signing hash", () => {
  it("verifies the frozen snapshot and normalizes equivalent email input", () => {
    expect(verifyContractSignatureHash(signed)).toBe("verified");
    expect(
      verifyContractSignatureHash({
        ...signed,
        signerEmail: " SAM@EXAMPLE.TEST ",
      }),
    ).toBe("verified");
  });

  it.each([
    {
      documentSnapshot: documentSnapshot.replaceAll(
        "Agreed scope",
        "Different scope",
      ),
    },
    { signerName: "Morgan Tester" },
    { signerEmail: "someone-else@example.test" },
    { signedAt: new Date(evidence.signedAt.getTime() + 1) },
    { contractId: "another-id" },
    { signatureHash: "a".repeat(64) },
  ])("detects changed evidence %o", (change) => {
    expect(verifyContractSignatureHash({ ...signed, ...change })).toBe(
      "tampered",
    );
  });

  it("labels missing snapshots and old hash versions as legacy", () => {
    expect(
      verifyContractSignatureHash({ ...signed, documentSnapshot: null }),
    ).toBe("legacy_unverifiable");
    expect(
      verifyContractSignatureHash({ ...signed, signingHashVersion: null }),
    ).toBe("legacy_unverifiable");
  });
});
