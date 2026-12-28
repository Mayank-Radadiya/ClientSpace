import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getClientIp } from "./client-ip";

beforeEach(() => {
  for (const key of [
    "VERCEL",
    "TRUSTED_PROXY_IP_HEADER",
    "TRUST_PROXY_X_FORWARDED_FOR",
  ]) {
    vi.stubEnv(key, undefined);
  }
});
afterEach(() => vi.unstubAllEnvs());

it("ignores forwarding headers when no trusted ingress is configured", () => {
  expect(
    getClientIp(
      new Headers({
        "x-forwarded-for": "192.0.2.1",
        "x-vercel-forwarded-for": "192.0.2.2",
        "x-real-ip": "192.0.2.3",
      }),
    ),
  ).toBeNull();
});

it("uses the last hop written by a configured appending proxy", () => {
  vi.stubEnv("TRUST_PROXY_X_FORWARDED_FOR", "true");
  expect(
    getClientIp(
      new Headers({
        "x-forwarded-for": "192.0.2.1, 203.0.113.5",
      }),
    ),
  ).toBe("203.0.113.5");
  expect(
    getClientIp(
      new Headers({
        "x-forwarded-for": "192.0.2.1, invalid",
      }),
    ),
  ).toBeNull();
});

it("uses the Vercel-controlled header on Vercel", () => {
  vi.stubEnv("VERCEL", "1");
  expect(
    getClientIp(
      new Headers({
        "x-vercel-forwarded-for": "2001:0db8:0:0:0:0:0:1",
        "x-forwarded-for": "192.0.2.1",
      }),
    ),
  ).toBe("2001:db8::1");
});

it("accepts one IP from the trusted overwrite header", () => {
  vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "CF-Connecting-IP");
  expect(getClientIp(new Headers({ "cf-connecting-ip": "203.0.113.5" }))).toBe(
    "203.0.113.5",
  );
  expect(
    getClientIp(new Headers({ "cf-connecting-ip": "203.0.113.5, 192.0.2.1" })),
  ).toBeNull();
});
