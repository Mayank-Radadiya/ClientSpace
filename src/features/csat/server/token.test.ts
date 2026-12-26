import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueSurveyToken, verifySurveyToken } from "./token";

const target = {
  orgId: "00000000-0000-4000-8000-000000000001",
  projectId: "00000000-0000-4000-8000-000000000002",
  clientId: "00000000-0000-4000-8000-000000000003",
};
const issuedAt = new Date("2028-01-01T00:00:00Z");

beforeEach(() => vi.stubEnv("INTERNAL_API_SECRET", "test-only-secret"));
afterEach(() => vi.unstubAllEnvs());

it("signs an expiring token for the exact target with a fresh nonce", () => {
  const token = issueSurveyToken(target, issuedAt);
  expect(verifySurveyToken(token, issuedAt)).toMatchObject({
    status: "valid",
    claims: { ...target, exp: 1830902400 },
  });
  expect(issueSurveyToken(target, issuedAt)).not.toBe(token);
});

it("rejects a modified target with the original signature", () => {
  const [payload, signature] = issueSurveyToken(target, issuedAt).split(".");
  const body: Record<string, unknown> = JSON.parse(
    Buffer.from(payload!, "base64url").toString("utf8"),
  );
  body.orgId = target.clientId;
  const forgedPayload = Buffer.from(JSON.stringify(body)).toString("base64url");
  expect(verifySurveyToken(`${forgedPayload}.${signature}`, issuedAt)).toEqual({
    status: "unavailable",
  });
});

it.each(["=", "\n"])("rejects a token with suffix %j", (suffix) => {
  const token = issueSurveyToken(target, issuedAt);
  expect(verifySurveyToken(token + suffix, issuedAt)).toEqual({
    status: "unavailable",
  });
});

it("rejects a signature encoded with nonzero padding bits", () => {
  const token = issueSurveyToken(target, issuedAt);
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const alternateLastCharacter = alphabet[alphabet.indexOf(token.at(-1)!) + 1];
  expect(
    verifySurveyToken(token.slice(0, -1) + alternateLastCharacter, issuedAt),
  ).toEqual({
    status: "unavailable",
  });
});

it("rejects the token at its expiry without returning claims", () => {
  const token = issueSurveyToken(target, issuedAt);
  expect(verifySurveyToken(token, new Date("2028-01-08T00:00:00Z"))).toEqual({
    status: "expired",
  });
});

it("cannot issue or accept tokens when the server secret goes missing", () => {
  const token = issueSurveyToken(target, issuedAt);
  vi.stubEnv("INTERNAL_API_SECRET", undefined);
  expect(verifySurveyToken(token, issuedAt)).toEqual({ status: "unavailable" });
  expect(() => issueSurveyToken(target, issuedAt)).toThrow();
});
