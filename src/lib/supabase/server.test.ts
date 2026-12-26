import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "./server";

const { getAll, setCookie } = vi.hoisted(() => ({
  getAll: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll, set: setCookie }),
}));

const fetch = vi.fn<typeof globalThis.fetch>();
const authCookie = "sb-fixture-auth-token";
const user = {
  id: "10000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "client@example.test",
  user_metadata: {},
  app_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};

function session(expiresAt: number) {
  return {
    access_token: "fixture-access-token",
    expires_at: expiresAt,
    expires_in: 3600,
    refresh_token: "fixture-refresh-token",
    token_type: "bearer",
    user,
  };
}

function setSessionCookie(expiresAt: number) {
  const value = Buffer.from(JSON.stringify(session(expiresAt))).toString(
    "base64url",
  );
  getAll.mockReturnValue([{ name: authCookie, value: `base64-${value}` }]);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "fixture-public-key");
  vi.stubGlobal("fetch", fetch);
  setSessionCookie(1);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps expired read-only sessions from rotating tokens or emitting cookies", async () => {
  fetch.mockResolvedValue(
    Response.json({ code: "refresh_token_not_found" }, { status: 400 }),
  );

  const supabase = await createClient({ readOnly: true });
  const { data } = await supabase.auth.getUser();

  expect(data.user).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(setCookie).not.toHaveBeenCalled();
});

it("validates a current session with Supabase Auth in read-only mode", async () => {
  setSessionCookie(Math.floor(Date.now() / 1000) + 3600);
  fetch.mockResolvedValue(Response.json(user));

  const supabase = await createClient({ readOnly: true });
  const { data, error } = await supabase.auth.getUser();

  expect(error).toBeNull();
  expect(data.user?.id).toBe(user.id);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    "https://fixture.supabase.co/auth/v1/user",
    expect.objectContaining({ method: "GET" }),
  );
  expect(setCookie).not.toHaveBeenCalled();
});
