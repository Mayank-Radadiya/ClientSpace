import { describe, it, expect, vi, beforeEach } from "vitest";
import type { User } from "@supabase/supabase-js";
import { getCachedUser } from "./getCachedUser";
import { redis } from "@/lib/redis";
import { createClient } from "@/lib/supabase/server";

// Mock the dependencies
vi.mock("@/lib/redis", () => {
  return {
    redis: {
      get: vi.fn(),
      setex: vi.fn(),
    },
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
  const mockJwt = "header.payload.signature123";
  const expectedKey = "clientspace:dev:session:signature123";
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
});
