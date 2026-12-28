import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  attachmentFilename,
  createShareToken,
  hashSharePassword,
  issueShareProof,
  verifySharePassword,
  verifyShareProof,
} from "./security";

beforeEach(() => {
  vi.stubEnv("SHARE_PROOF_SECRET", undefined);
  vi.stubEnv("INTERNAL_API_SECRET", undefined);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
});
afterEach(() => vi.unstubAllEnvs());

const binding = {
  id: "share-link",
  tokenHash: "token-digest",
  passwordHash: "salted-password-hash",
};

it("issues independent URL-safe tokens with 32 bytes of entropy each", () => {
  const first = createShareToken();
  const second = createShareToken();

  expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(Buffer.from(first, "base64url")).toHaveLength(32);
  expect(second).not.toBe(first);
});

it("salts passwords independently and rejects an incorrect password", async () => {
  const first = await hashSharePassword("correct horse");
  const second = await hashSharePassword("correct horse");

  expect(first).not.toBe(second);
  expect(first).not.toContain("correct horse");
  await expect(verifySharePassword("incorrect horse", first)).resolves.toBe(
    false,
  );
  await expect(verifySharePassword("correct horse", first)).resolves.toBe(true);
  await expect(verifySharePassword("correct horse", "legacy")).resolves.toBe(
    false,
  );
});

it("binds proofs to their purpose, link, password and expiration", () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-signing-configuration");
  const now = 1_800_000_000_000;
  const proof = issueShareProof("unlock", binding, now);

  expect(verifyShareProof("unlock", binding, proof, now)).toBe(true);
  expect(verifyShareProof("download", binding, proof, now)).toBe(false);
  expect(
    verifyShareProof("unlock", { ...binding, id: "other" }, proof, now),
  ).toBe(false);
  expect(
    verifyShareProof("unlock", { ...binding, tokenHash: "other" }, proof, now),
  ).toBe(false);
  expect(
    verifyShareProof("unlock", { ...binding, passwordHash: "new" }, proof, now),
  ).toBe(false);
  expect(verifyShareProof("unlock", binding, `${proof}x`, now)).toBe(false);
  expect(verifyShareProof("unlock", binding, proof, now + 31 * 60_000)).toBe(
    false,
  );

  const download = { ...binding, versionId: "initial-version" };
  const receipt = issueShareProof("download", download, now);
  expect(verifyShareProof("download", download, receipt, now)).toBe(true);
  expect(
    verifyShareProof(
      "download",
      { ...download, versionId: "superseded" },
      receipt,
      now,
    ),
  ).toBe(false);
});

it("cannot issue or validate proofs without a configured server secret", () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-signing-configuration");
  const proof = issueShareProof("unlock", binding);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

  expect(issueShareProof("unlock", binding)).toBeNull();
  expect(issueShareProof("download", binding)).toBeNull();
  expect(verifyShareProof("unlock", binding, proof)).toBe(false);
});

it("sanitizes an attachment name into quoted-header-safe ASCII", () => {
  expect(attachmentFilename('../Ångström"\\\r\n.svg')).toBe("ngstr_m_.svg");
  expect(attachmentFilename("..")).toBe("download");
});

it("prefers a dedicated share-proof secret and fails closed without key material", () => {
  const binding = { id: "link", tokenHash: "digest", passwordHash: null };
  vi.stubEnv("NODE_ENV", "production");
  expect(issueShareProof("unlock", binding)).toBeNull();
  vi.stubEnv("SHARE_PROOF_SECRET", "dedicated-share-fixture");
  const proof = issueShareProof("unlock", binding);
  expect(proof).toEqual(expect.any(String));
  expect(verifyShareProof("unlock", binding, proof)).toBe(true);
  vi.stubEnv("SHARE_PROOF_SECRET", "other-share-fixture");
  expect(verifyShareProof("unlock", binding, proof)).toBe(false);
});
