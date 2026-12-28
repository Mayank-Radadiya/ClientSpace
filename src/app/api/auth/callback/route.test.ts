import { expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      exchangeCodeForSession: async () => ({ error: null }),
      getUser: async () => ({ data: { user: null } }),
    },
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS: vi.fn() }));

it.each([
  ["/portal?tab=files", "/portal?tab=files"],
  ["/%5cworkspace", "/dashboard"],
  ["/x\ny", "/dashboard"],
])("resolves the callback return path %j", async (next, expected) => {
  const url = new URL("https://app.example.test/api/auth/callback");
  url.searchParams.set("code", "test-code");
  url.searchParams.set("next", next);
  const response = await GET(new Request(url));
  expect(response.headers.get("location")).toBe(
    "https://app.example.test" + expected,
  );
});
