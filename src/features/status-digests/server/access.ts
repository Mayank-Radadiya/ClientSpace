import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { clients } from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import { getRedis, getRedisKey } from "@/lib/redis";
import type { TRPCContext } from "@/lib/trpc/init";
import { digestId } from "../schemas";

type Audience = "team" | "client";
type Change = "generate" | "edit" | "publish" | "retryEmail";

function denied() {
  return new TRPCError({
    code: "FORBIDDEN",
    message: "Select a workspace where you have access to status digests.",
  });
}

/** Pick only active, non-archived client records in the specified workspace. */
export function activeDigestClient(orgId: string) {
  return and(
    eq(clients.orgId, orgId),
    eq(clients.status, "active"),
    ne(clients.lifecycleStatus, "archived"),
  );
}

/**
 * Require explicit workspace selection and a matching membership.
 * The proxy's verified client host is an explicit selection and takes precedence over the cookie in tRPC context.
 */
export function requireDigestWorkspace(
  ctx: TRPCContext,
  audience: Audience,
  requestedScope?: string,
) {
  if (
    !digestId.safeParse(ctx.activeOrgId).success ||
    ctx.activeOrgId !== ctx.orgId ||
    !ctx.availableOrgs.some(
      ({ orgId, role }) => orgId === ctx.orgId && role === ctx.role,
    ) ||
    (audience === "client"
      ? ctx.role !== "client"
      : !["owner", "admin", "member"].includes(ctx.role))
  )
    throw denied();
  const scope = `${ctx.orgId}/${ctx.userId}/${ctx.role}`;
  if (requestedScope !== undefined && requestedScope !== scope) throw denied();
  return scope;
}

/** Resolve one active client identity and fail closed when the account is linked ambiguously. */
export async function resolveDigestClient(
  tx: TransactionScope,
  ctx: TRPCContext,
) {
  const linked = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(and(activeDigestClient(ctx.orgId), eq(clients.userId, ctx.userId)))
    .limit(2);
  const [client] = linked;
  if (!client || linked.length !== 1) throw denied();
  return client.id;
}

/** Recheck current role inside the RLS transaction used for the digest operation. */
export async function withDigestWorkspace<T>(
  ctx: TRPCContext,
  audience: Audience,
  scope: string | undefined,
  run: (tx: TransactionScope) => Promise<T>,
) {
  requireDigestWorkspace(ctx, audience, scope);
  try {
    return await withRLS(ctx, async (tx) => {
      if ((await getActiveOrgRole(tx, ctx)) !== ctx.role) throw denied();
      return run(tx);
    });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not complete the digest request. Try again.",
    });
  }
}

const maxLocalKeys = 1_024;
let localMinute = -1;
const localRequests = new Map<string, number>();

function reserveLocal(key: string, minute: number, max: number) {
  if (minute !== localMinute) {
    localRequests.clear();
    localMinute = minute;
  }
  const count = localRequests.get(key);
  if (count === undefined && localRequests.size >= maxLocalKeys) return false;
  if ((count ?? 0) >= max) return false;
  localRequests.set(key, (count ?? 0) + 1);
  return true;
}

async function reserveRedis(key: string, max: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN
    )
      throw new Error();
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Quota request timed out.")),
        1_000,
      );
    });
    const count = await Promise.race([
      deadline,
      getRedis().eval(
        `local count = tonumber(redis.call('GET', KEYS[1]) or '0')
         if count >= tonumber(ARGV[1]) then return 0 end
         if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], 60) end
         return 1`,
        [getRedisKey(key)],
        [max],
      ),
    ]);
    if (count !== 0 && count !== 1) throw new Error("Invalid quota response.");
    return count === 1;
  } catch {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Digest changes are temporarily unavailable. Try again.",
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Rate-limit digest writes per user, with a separate tighter limit for model generation. */
export async function enforceDigestMutationLimit(
  userId: string,
  action: Change,
) {
  const minute = Math.floor(Date.now() / 60_000);
  const group = action === "generate" ? "generation" : "write";
  const max = action === "generate" ? 4 : 20;
  const key = `status-digests:${group}:${userId}:${minute}`;
  const configured =
    process.env.NODE_ENV === "production" ||
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.UPSTASH_REDIS_REST_TOKEN;
  const allowed = configured
    ? await reserveRedis(key, max)
    : reserveLocal(key, minute, max);
  if (!allowed) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Digest change limit reached. Try again next minute.",
    });
  }
}
