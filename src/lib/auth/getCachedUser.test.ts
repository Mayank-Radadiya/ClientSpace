import { createHash } from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { User } from "@supabase/supabase-js";
import { invalidateUserCache } from "./invalidateUserCache";
import { getCachedUser } from "./getCachedUser";
import { isTokenBlocked, redis } from "@/lib/redis";
import { createClient } from "@/lib/supabase/server";

// Mock the dependencies
vi.mock("@/lib/redis", () => {
  return {
    redis: {
      get: vi.fn(),
      setex: vi.fn(),
      del: vi.fn(),
    },
    isTokenBlocked: vi.fn().mockResolvedValue(false),
    getRedisKey: vi.fn((key: string) => `clientspace:dev:${key}`),
  };
});

vi.mock("@/lib/supabase/server", () => {
  const mockGetUser = vi.fn();
  return {
    createClient: vi.fn(() => ({
      auth: {
        getUser: mockGetUser,
      },
    })),
  };
});

describe("getCachedUser", () => {
  function token(exp: number) {
    const payload = Buffer.from(
      JSON.stringify({ exp, jti: "test-jti" }),
    ).toString("base64url");
    return `header.${payload}.signature123`;
  }
  const mockJwt = token(Math.floor(Date.now() / 1000) + 300);
  const expectedKey =
    "clientspace:dev:session:" +
    createHash("sha256").update(mockJwt).digest("hex");
  const mockUser: User = {
    id: "user-123",
    email: "test@example.com",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return cached user and NOT call Supabase when cache is warm", async () => {
    vi.mocked(redis.get).mockResolvedValue(mockUser);
    const mockSupabaseClient = await createClient();

    const result = await getCachedUser(mockJwt);

    expect(redis.get).toHaveBeenCalledWith(expectedKey);
    expect(mockSupabaseClient.auth.getUser).not.toHaveBeenCalled();
    expect(result).toEqual(mockUser);
  });

  it("should call Supabase on cache miss, cache the result, and return the user", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);
    const mockSupabaseClient = await createClient();
    vi.mocked(mockSupabaseClient.auth.getUser).mockResolvedValue({
      data: { user: mockUser },
      error: null,
    });

    const result = await getCachedUser(mockJwt);

    expect(redis.get).toHaveBeenCalledWith(expectedKey);
    expect(mockSupabaseClient.auth.getUser).toHaveBeenCalledWith(mockJwt);
    expect(redis.setex).toHaveBeenCalledWith(
      expectedKey,
      55,
      JSON.stringify(mockUser),
    );
    expect(result).toEqual(mockUser);
  });

  it("should gracefully handle Redis errors, fall back to Supabase, and return the user", async () => {
    vi.mocked(redis.get).mockRejectedValue(
      new Error("Redis connection timed out"),
    );
    const mockSupabaseClient = await createClient();
    vi.mocked(mockSupabaseClient.auth.getUser).mockResolvedValue({
      data: { user: mockUser },
      error: null,
    });

    const result = await getCachedUser(mockJwt);

    expect(redis.get).toHaveBeenCalledWith(expectedKey);
    expect(mockSupabaseClient.auth.getUser).toHaveBeenCalledWith(mockJwt);
    expect(result).toEqual(mockUser);
  });

  it("rejects malformed JSON and expired tokens before looking up cached users", async () => {
    vi.mocked(redis.get).mockResolvedValue(mockUser);
    await expect(
      getCachedUser("header.payload.signature123"),
    ).resolves.toBeNull();
    await expect(
      getCachedUser(token(Math.floor(Date.now() / 1000) - 1)),
    ).resolves.toBeNull();
    expect(redis.get).not.toHaveBeenCalled();
  });

  it("caps the cache TTL at token expiry", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);
    const client = await createClient();
    vi.mocked(client.auth.getUser).mockResolvedValue({
      data: { user: mockUser },
      error: null,
    });
    const expiring = token(Math.floor(Date.now() / 1000) + 7);
    await expect(getCachedUser(expiring)).resolves.toEqual(mockUser);
    const [, ttl] = vi.mocked(redis.setex).mock.calls[0]!;
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(7);
  });

  it("rejects a revoked Supabase token with no jti before using its cached user", async () => {
    const payload = Buffer.from(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 300 }),
    ).toString("base64url");
    const jwt = `header.${payload}.signature123`;
    vi.mocked(isTokenBlocked).mockResolvedValueOnce(true);
    vi.mocked(redis.get).mockResolvedValue(mockUser);
    await expect(getCachedUser(jwt)).resolves.toBeNull();
    expect(isTokenBlocked).toHaveBeenCalledWith(
      "sha256:" + createHash("sha256").update(jwt).digest("hex"),
    );
    expect(redis.get).not.toHaveBeenCalled();
  });

  it("evicts the same hashed session when invalidating the token", async () => {
    await invalidateUserCache(mockJwt);
    expect(redis.del).toHaveBeenCalledExactlyOnceWith(expectedKey);
  });

  it("rejects a non-canonical signature encoding before lookup", async () => {
    const [, payload] = mockJwt.split(".");
    await expect(getCachedUser(`header.${payload}.x`)).resolves.toBeNull();
    expect(redis.get).not.toHaveBeenCalled();
  });
});
