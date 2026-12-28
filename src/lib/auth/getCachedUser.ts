import { createHash } from "node:crypto";
import { type User } from "@supabase/supabase-js";
import { z } from "zod";
import { redis, getRedisKey, isTokenBlocked } from "@/lib/redis";
import { createClient } from "@/lib/supabase/server";

const claimsSchema = z.object({
  exp: z
    .number()
    .int()
    .positive()
    .max(Math.floor(Number.MAX_SAFE_INTEGER / 1000)),
  jti: z.string().min(1).max(256).optional(),
});

function tokenDigest(jwt: string): string {
  return createHash("sha256").update(jwt).digest("hex");
}

/** Use the full token to isolate cached identities and their invalidation. */
export function sessionCacheKey(jwt: string): string {
  return getRedisKey(`session:${tokenDigest(jwt)}`);
}

/** Read expiry and revocation identifiers from a token before provider validation. */
export function readAccessTokenClaims(jwt: string) {
  const parts = jwt.split(".");
  const signature = parts[2];
  if (
    parts.length !== 3 ||
    !signature ||
    parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part)) ||
    Buffer.from(signature, "base64url").toString("base64url") !== signature
  ) {
    return null;
  }

  try {
    const payload: unknown = JSON.parse(
      Buffer.from(parts[1]!, "base64url").toString("utf-8"),
    );
    const parsed = claimsSchema.safeParse(payload);
    if (!parsed.success) return null;
    return {
      expiresAt: parsed.data.exp * 1000,
      // Supabase tokens can omit jti. Revoke the exact token in that case.
      blockId: parsed.data.jti ?? `sha256:${tokenDigest(jwt)}`,
    };
  } catch {
    return null;
  }
}

/** Resolve a live, unrevoked JWT from the session cache or Supabase Auth. */
export async function getCachedUser(jwt: string): Promise<User | null> {
  const claims = readAccessTokenClaims(jwt);
  if (!claims || claims.expiresAt <= Date.now()) return null;
  if (await isTokenBlocked(claims.blockId)) return null;

  const key = sessionCacheKey(jwt);
  try {
    const cached = await redis.get<User | string>(key);
    const user =
      typeof cached === "string" ? (JSON.parse(cached) as User) : cached;
    if (user?.id) return claims.expiresAt > Date.now() ? user : null;
  } catch (error) {
    console.error("[getCachedUser] Redis get error:", error);
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(jwt);
    const remainingMs = claims.expiresAt - Date.now();
    if (error || !user || remainingMs <= 0) return null;

    const ttl = Math.min(55, Math.floor(remainingMs / 1000));
    if (ttl > 0) {
      try {
        await redis.setex(key, ttl, JSON.stringify(user));
      } catch (error) {
        console.error("[getCachedUser] Redis setex error:", error);
      }
    }

    return claims.expiresAt > Date.now() ? user : null;
  } catch (error) {
    console.error("[getCachedUser] Supabase getUser failed:", error);
    return null;
  }
}
