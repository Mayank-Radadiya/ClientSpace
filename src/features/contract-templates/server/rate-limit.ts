import { TRPCError } from "@trpc/server";
import { getMutationRateLimiter } from "@/lib/redis";

const windowMs = 60_000;
const maxWrites = 30;
const maxLocalUsers = 4096;
const windows = new Map<string, { expiresAt: number; count: number }>();

function allowLocalWrite(userId: string) {
  const now = Date.now();
  for (const [key, window] of windows) {
    if (window.expiresAt > now) break;
    windows.delete(key);
  }

  const window = windows.get(userId);
  if (window) {
    if (window.count >= maxWrites) return false;
    window.count++;
    return true;
  }

  // Reject new keys at capacity so eviction cannot reset a live write quota.
  if (windows.size >= maxLocalUsers) return false;
  windows.set(userId, { expiresAt: now + windowMs, count: 1 });
  return true;
}

async function allowWrite(userId: string) {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } =
    process.env;
  if (process.env.NODE_ENV !== "production" && !url && !token)
    return allowLocalWrite(userId);

  if (url && token) {
    try {
      const result = await getMutationRateLimiter().limit(userId);
      if (result.reason !== "timeout") return result.success;
    } catch {
      // The configured limiter must confirm the write is within quota.
    }
  }

  throw new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "The contract library is temporarily busy. Try again shortly.",
  });
}

/** Enforce a user-scoped quota before changing the library or creating a draft. */
export async function limitLibraryMutation(userId: string) {
  if (await allowWrite(userId)) return;
  throw new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message: "Wait a minute before trying again.",
  });
}
