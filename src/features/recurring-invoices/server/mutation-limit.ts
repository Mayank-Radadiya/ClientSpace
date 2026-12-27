import { TRPCError } from "@trpc/server";
import { getRedis, getRedisKey } from "@/lib/redis";

const perMinute = 30;
const maxLocalActors = 1024;
const redisTimeoutMs = 1_000;
const localCounts = new Map<string, number>();
let localMinute: number | undefined;

function reserveLocally(userId: string, minute: number) {
  if (localMinute !== minute) {
    localCounts.clear();
    localMinute = minute;
  }
  const previous = localCounts.get(userId);
  if (previous === undefined && localCounts.size >= maxLocalActors)
    return false;
  const count = previous ?? 0;
  if (count >= perMinute) return false;
  localCounts.set(userId, count + 1);
  return true;
}

async function reserveInRedis(userId: string, minute: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN
    )
      throw new Error();
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Redis deadline exceeded")),
        redisTimeoutMs,
      );
    });
    const reserved = await Promise.race([
      deadline,
      Promise.resolve().then(() =>
        getRedis().eval(
          `local count = tonumber(redis.call('GET', KEYS[1]) or '0')
         if count >= tonumber(ARGV[1]) then return 0 end
         if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], 60) end
         return 1`,
          [getRedisKey(`recurring-invoices:mutations:${userId}:${minute}`)],
          [perMinute],
        ),
      ),
    ]);
    if (reserved !== 0 && reserved !== 1)
      throw new Error("Invalid Redis quota response");
    return reserved === 1;
  } catch {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message:
        "Recurring invoice changes are temporarily unavailable. Try again.",
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Limit recurring mutations per user, using a bounded local window only without Redis configuration. */
export async function enforceRecurringMutationLimit(userId: string) {
  const minute = Math.floor(Date.now() / 60_000);
  const redisConfigured =
    process.env.NODE_ENV === "production" ||
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.UPSTASH_REDIS_REST_TOKEN;
  const allowed = redisConfigured
    ? await reserveInRedis(userId, minute)
    : reserveLocally(userId, minute);
  if (!allowed) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message:
        "The recurring invoice change limit was reached. Try again next minute.",
    });
  }
}
