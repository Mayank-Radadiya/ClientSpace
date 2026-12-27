import { afterEach, expect, it, vi } from "vitest";
import {
  DEFAULT_APP_ORIGIN,
  getAppOrigin,
  getClientInviteUrl,
  parseAppOrigin,
} from "./app-url";

afterEach(() => vi.unstubAllEnvs());

it("normalizes deployment origins for app links", () => {
  vi.stubEnv(
    "NEXT_PUBLIC_APP_URL",
    "https://preview.example:3100/subpath?x=1#top",
  );
  expect(getAppOrigin()).toBe("https://preview.example:3100");
  expect(parseAppOrigin("http://localhost:3000/")).toBe(
    "http://localhost:3000",
  );
});

it.each([
  undefined,
  "app.example",
  "//example.test",
  "javascript:alert(1)",
  "https://user@evil.test",
])("uses the public app when the configured URL is invalid (%s)", (value) => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", value);
  expect(getAppOrigin()).toBe(DEFAULT_APP_ORIGIN);
});

it.each([
  "http://localhost:3000",
  "http://127.0.0.1:3100",
  "https://[::1]:3000",
])("routes external client invitations away from %s", (value) => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", value);
  expect(getClientInviteUrl("a+b")).toBe(
    `${DEFAULT_APP_ORIGIN}/client/auth?token=a%2Bb`,
  );
});

it("uses the configured public HTTPS origin for an invitation", () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://portal.example.test/app?dev=1");
  expect(getClientInviteUrl("token")).toBe(
    "https://portal.example.test/client/auth?token=token",
  );
});

it.each(["", "http://portal.example.test", "https://user@portal.example.test"])(
  "withholds the invitation link for invalid public configuration (%s)",
  (value) => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", value);
    expect(getClientInviteUrl("token")).toBeNull();
  },
);
