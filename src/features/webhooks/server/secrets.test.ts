import { afterEach, describe, expect, it, vi } from "vitest";

const key = Buffer.alloc(32, 42).toString("base64");
const scope = {
  orgId: "10000000-0000-4000-8000-000000000001",
  subscriptionId: "10000000-0000-4000-8000-000000000002",
};

afterEach(() => vi.unstubAllEnvs());

describe("webhook signing secrets", () => {
  it("generates and encrypts a fresh 32-byte secret with tenant-bound authentication", async () => {
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", key);
    const { createSigningSecret, decryptSigningSecret } =
      await import("./secrets");
    const first = createSigningSecret(scope);
    const second = createSigningSecret(scope);
    expect(first.secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(first.secret).not.toBe(second.secret);
    expect(first.prefix).toBe("whsec_");
    expect(first.ciphertext).not.toContain(first.secret);
    expect(decryptSigningSecret(first.ciphertext, scope)).toBe(first.secret);
    expect(() =>
      decryptSigningSecret(first.ciphertext, {
        ...scope,
        orgId: scope.subscriptionId,
      }),
    ).toThrow();
    const parts = first.ciphertext.split(".");
    parts[3] = Buffer.alloc(32).toString("base64url");
    expect(() => decryptSigningSecret(parts.join("."), scope)).toThrow();
  });

  it("decrypts a rotated secret when the request UUID casing differs from PostgreSQL", async () => {
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", key);
    const { createSigningSecret, decryptSigningSecret } =
      await import("./secrets");
    const subscriptionId = "B0000000-0000-4000-8000-00000000000A";
    const created = createSigningSecret({ ...scope, subscriptionId });
    expect(
      decryptSigningSecret(created.ciphertext, {
        ...scope,
        subscriptionId: subscriptionId.toLowerCase(),
      }),
    ).toBe(created.secret);
  });

  it.each([
    undefined,
    "",
    "broken",
    Buffer.alloc(31).toString("base64"),
    key.trim().replace(/=$/, ""),
  ])("fails closed with key %s", async (invalid) => {
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", invalid);
    const { createSigningSecret } = await import("./secrets");
    expect(() => createSigningSecret(scope)).toThrow(/encryption key/i);
  });

  it("signs the supplied bytes and Unix timestamp with HMAC-SHA256", async () => {
    const { signWebhook } = await import("./secrets");
    const { createHmac, timingSafeEqual } = await import("node:crypto");
    const body = '{"test": "é"}';
    const header = signWebhook("whsec_test", body, 1_700_000_000);
    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    const signature = Buffer.from(header.split("v1=")[1]!, "hex");
    const expected = createHmac("sha256", "whsec_test")
      .update('1700000000.{"test": "é"}')
      .digest();
    expect(timingSafeEqual(signature, expected)).toBe(true);
    expect(
      signWebhook("whsec_test", body.replace(" ", ""), 1_700_000_000),
    ).not.toBe(header);
  });
});
