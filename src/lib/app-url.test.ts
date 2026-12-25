import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_APP_ORIGIN, getAppOrigin, parseAppOrigin } from "./app-url";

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
