import { redis } from "@/lib/redis";
import { sessionCacheKey } from "./getCachedUser";

/** Evict the user cached for a specific access token after session invalidation. */
export async function invalidateUserCache(jwt: string): Promise<void> {
  if (!jwt) return;
  try {
    await redis.del(sessionCacheKey(jwt));
  } catch (error) {
    console.error(
      "[invalidateUserCache] Failed to delete session key from Redis:",
      error,
    );
  }
}
