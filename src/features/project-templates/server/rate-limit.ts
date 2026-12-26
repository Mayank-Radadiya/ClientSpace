import { TRPCError } from "@trpc/server";
import { Ratelimit } from "@upstash/ratelimit";
import { getRedis, getRedisKey } from "@/lib/redis";

const maxWrites = 30;
const windowMs = 60_000;
const maxUsers = 5_000;
const localWindows = new Map<string, { remaining: number; reset: number }>();
let remoteLimiter: Ratelimit | undefined;

function allowLocalWrite(userId: string) {
  const now = Date.now();
  const current = localWindows.get(userId);
  if (current && current.reset > now) {
    if (current.remaining === 0) return false;
    current.remaining--;
    return true;
  }
  localWindows.delete(userId);
  if (localWindows.size >= maxUsers) {
    for (const [id, window] of localWindows) {
      if (window.reset <= now) localWindows.delete(id);
      else break;
    }
  }
  if (localWindows.size >= maxUsers) return false;
  localWindows.set(userId, { remaining: maxWrites - 1, reset: now + windowMs });
  return true;
}

/** Limit template and checklist writes per user across workspaces. */
export async function limitProjectTemplateMutation(userId: string) {
  let allowed: boolean;
  if (
    process.env.NODE_ENV !== "production" &&
    !process.env.UPSTASH_REDIS_REST_URL &&
    !process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    allowed = allowLocalWrite(userId);
  } else {
    try {
      if (
        !process.env.UPSTASH_REDIS_REST_URL ||
        !process.env.UPSTASH_REDIS_REST_TOKEN
      )
        throw new Error();
      remoteLimiter ??= new Ratelimit({
        redis: getRedis(),
        limiter: Ratelimit.slidingWindow(maxWrites, "60 s"),
        prefix: getRedisKey("ratelimit:project-templates"),
        timeout: 1_000,
      });
      const result = await remoteLimiter.limit(userId);
      if (result.reason === "timeout")
        throw new Error("Rate limit check timed out.");
      allowed = result.success;
    } catch {
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "Changes are temporarily unavailable. Try again in a moment.",
      });
    }
  }
  if (!allowed) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many changes. Wait a minute and try again.",
    });
  }
}
