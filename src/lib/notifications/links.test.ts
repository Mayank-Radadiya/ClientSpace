import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_APP_ORIGIN } from "@/lib/app-url";
import { notificationActionPath, notificationActionUrl } from "./links";

const origin = "https://app.example.test";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_APP_URL", origin));
afterEach(() => vi.unstubAllEnvs());

it.each([
  ["/projects/prj/files/asset", "/portal/projects/prj/files"],
  [
    "/projects/prj?tab=files#comments",
    "/portal/projects/prj?tab=files#comments",
  ],
  ["/invoices/inv", "/portal/invoices/inv"],
  ["/portal/invoices/inv", "/portal/invoices/inv"],
  ["/settings/notifications", "/portal/settings"],
  ["/contracts/con", "/portal"],
])("uses a real portal route for a client link to %s", (input, expected) => {
  expect(notificationActionUrl(`${origin}${input}`, "client")).toBe(
    `${origin}${expected}`,
  );
});

it.each(["owner", "admin", "member"])(
  "preserves the agency file route for %s",
  (role) => {
    const file = "/projects/prj/files/asset";
    expect(notificationActionUrl(file, role)).toBe(`${origin}${file}`);
  },
);

it.each([
  "javascript:alert(1)",
  "//other.example/external",
  "https://user@app.example.test/invoices",
  "https://app.example.test//other.example/external",
])("does not link outside the app (%s)", (input) =>
  expect(notificationActionUrl(input, "client")).toBeUndefined(),
);

it("maps stored links from the original app to the current portal host", () => {
  const stored = `${DEFAULT_APP_ORIGIN}/invoices/inv`;
  expect(notificationActionPath(stored, "client")).toBe("/portal/invoices/inv");
  expect(notificationActionPath(stored, "owner")).toBe("/invoices/inv");
});

it.each([
  ["client", "/portal/messages", "member"],
  ["member", "/messages", "client"],
])(
  "keeps a workspace handoff for %s exactly once and rejects a mismatched role",
  (role, path, otherRole) => {
    const orgId = "10000000-0000-4000-8000-000000000002";
    const next = `${path}?thread=10000000-0000-4000-8000-000000000003`;
    const handoff = `/switch-org/open?${new URLSearchParams({ orgId, next })}`;
    expect(notificationActionPath(handoff, role)).toBe(handoff);
    expect(notificationActionUrl(handoff, role, orgId)).toBe(
      `${origin}${handoff}`,
    );
    expect(notificationActionPath(handoff, otherRole)).toBeUndefined();
    expect(
      notificationActionUrl(
        handoff,
        role,
        "10000000-0000-4000-8000-000000000008",
      ),
    ).toBeUndefined();
  },
);
