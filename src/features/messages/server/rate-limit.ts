import { TRPCError } from "@trpc/server";
import { getMutationRateLimiter } from "@/lib/redis";

const maxWrites = 30;
const windowMs = 60_000;
const maxLocalUsers = 4096;
const localWindows = new Map<string, { expiresAt: number; writes: number }>();

function allowLocalWrite(userId: string) {
  const now = Date.now();
  for (const [id, window] of localWindows) {
    if (window.expiresAt > now) break;
    localWindows.delete(id);
  }

  const window = localWindows.get(userId);
  if (window) {
    if (window.writes >= maxWrites) return false;
    window.writes++;
    return true;
  }

  // Keep the process-local fallback bounded without evicting live quotas.
  if (localWindows.size >= maxLocalUsers) return false;
  localWindows.set(userId, { expiresAt: now + windowMs, writes: 1 });
  return true;
}

async function allowWrite(userId: string) {
  const { UPSTASH_REDIS_REST_TOKEN: token, UPSTASH_REDIS_REST_URL: url } =
    process.env;
  if (process.env.NODE_ENV !== "production" && !token && !url)
    return allowLocalWrite(userId);

  try {
    if (!url || !token) throw new Error();
    const result = await getMutationRateLimiter().limit(userId);
    if (result.reason !== "timeout") return result.success;
  } catch {
    // A configured limiter must confirm the write is within quota.
  }

  throw new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "Messaging is temporarily busy. Try again shortly.",
  });
}

/** Require a user-scoped write quota before persisting or notifying. */
export async function enforceMessagingWriteLimit(userId: string) {
  if (await allowWrite(userId)) return;

  throw new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message: "Please wait a minute before trying again.",
  });
}
