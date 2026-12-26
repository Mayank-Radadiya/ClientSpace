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

function setSessionCookie(expiresAt: number, chunked = false) {
  const value = Buffer.from(JSON.stringify(session(expiresAt))).toString(
    "base64url",
  );
  const encoded = `base64-${value}`;
  getAll.mockReturnValue(
    chunked
      ? [
          { name: `${authCookie}.0`, value: encoded.slice(0, 175) },
          { name: `${authCookie}.1`, value: encoded.slice(175) },
        ]
      : [{ name: authCookie, value: encoded }],
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "fixture-public-key");
  vi.stubGlobal("fetch", fetch);
  setSessionCookie(1);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([false, true])(
  "quietly treats an expired read-only session as missing (chunked cookie: %s)",
  async (chunked) => {
    setSessionCookie(1, chunked);
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});

    const supabase = await createClient({ readOnly: true });
    const { data, error } = await supabase.auth.getUser();

    expect(data.user).toBeNull();
    expect(error?.name).toBe("AuthSessionMissingError");
    expect(fetch).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  },
);

it.each([
  {
    description: "undecodable chunk",
    cookies: [
      { name: `${authCookie}.0`, value: "base64-ey" },
      { name: `${authCookie}.1`, value: "!invalid!" },
    ],
  },
  {
    description: "invalid session JSON",
    cookies: [{ name: authCookie, value: "base64-ew" }],
  },
  {
    description: "invalid session fields",
    cookies: [
      {
        name: authCookie,
        value: JSON.stringify({
          access_token: 42,
          refresh_token: "fixture-refresh-token",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        }),
      },
    ],
  },
])(
  "quietly signs out a read-only session with $description",
  async ({ cookies }) => {
    getAll.mockReturnValue(cookies);
    fetch.mockResolvedValue(Response.json(user));
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const logWarning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onUnhandledRejection = vi.fn();
    process.on("unhandledRejection", onUnhandledRejection);
    try {
      const supabase = await createClient({ readOnly: true });
      const [result] = await Promise.allSettled([supabase.auth.getUser()]);
      // The SDK emits INITIAL_SESSION asynchronously after creating the client.
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(onUnhandledRejection).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        status: "fulfilled",
        value: {
          data: { user: null },
          error: { name: "AuthSessionMissingError" },
        },
      });
      expect(fetch).not.toHaveBeenCalled();
      expect(setCookie).not.toHaveBeenCalled();
      expect(logError).not.toHaveBeenCalled();
      expect(logWarning).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", onUnhandledRejection);
    }
  },
);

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

it("still refreshes expired sessions and writes cookies in writable mode", async () => {
  fetch.mockImplementation(async (_input, init) =>
    Response.json(
      init?.method === "POST"
        ? session(Math.floor(Date.now() / 1000) + 3600)
        : user,
    ),
  );

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  expect(error).toBeNull();
  expect(data.user?.id).toBe(user.id);
  expect(fetch).toHaveBeenCalledWith(
    "https://fixture.supabase.co/auth/v1/token?grant_type=refresh_token",
    expect.objectContaining({ method: "POST" }),
  );
  expect(setCookie).toHaveBeenCalledWith(
    authCookie,
    expect.any(String),
    expect.any(Object),
  );
});
