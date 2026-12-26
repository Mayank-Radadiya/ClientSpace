import { TRPCError } from "@trpc/server";
import { Ratelimit } from "@upstash/ratelimit";
import { z } from "zod";
import { getRedis } from "@/lib/redis";
import {
  createTRPCRouter,
  protectedProcedure,
  type TRPCContext,
} from "@/lib/trpc/init";
import { webhookEventType, webhookEventTypes } from "../events";
import { listDeliveries, queueManualRetry } from "./deliveries";
import { getSlackStatus, saveSlackWebhook, testSlackWebhook } from "./slack";
import {
  createSubscription,
  listSubscriptions,
  removeSubscription,
  rotateSubscription,
  toggleSubscription,
} from "./subscriptions";
import { parseOutboundUrl } from "./transport";

const uuid = z.uuid();
const idInput = z.object({ id: uuid });
const mutationLimit = 15;
const windowMs = 60_000;
const localCapacity = 1024;
const localLimits = new Map<string, { expiresAt: number; used: number }>();
let distributedLimiter: Ratelimit | undefined;

/** Require explicit workspace selection and the verified administrator role for that workspace. */
export function canManageWebhooks(ctx: TRPCContext | null) {
  if (
    !ctx ||
    ctx.activeOrgId !== ctx.orgId ||
    !uuid.safeParse(ctx.activeOrgId).success
  )
    return false;
  return (
    (ctx.role === "owner" || ctx.role === "admin") &&
    ctx.availableOrgs.some(
      (org) => org.orgId === ctx.activeOrgId && org.role === ctx.role,
    )
  );
}

function localLimit(key: string) {
  const now = Date.now();
  const current = localLimits.get(key);
  if (current && current.expiresAt > now) {
    if (current.used >= mutationLimit) return false;
    current.used++;
    return true;
  }
  if (localLimits.size >= localCapacity) {
    for (const [stored, limit] of localLimits) {
      if (limit.expiresAt <= now) localLimits.delete(stored);
    }
    if (localLimits.size >= localCapacity) return false;
  }
  localLimits.set(key, { expiresAt: now + windowMs, used: 1 });
  return true;
}

/** Rate-limit all webhook writes per administrator, with a bounded local fallback in unconfigured deployments. */
export async function enforceWebhookMutationLimit(
  ctx: Pick<TRPCContext, "userId">,
) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  let allowed: boolean;
  if (process.env.NODE_ENV !== "production" && !url && !token) {
    allowed = localLimit(ctx.userId);
  } else {
    try {
      if (!url || !token) throw new Error();
      distributedLimiter ??= new Ratelimit({
        redis: getRedis(),
        limiter: Ratelimit.fixedWindow(mutationLimit, "1 m"),
        prefix: "ratelimit:webhooks",
        timeout: 1500,
      });
      const result = await distributedLimiter.limit(ctx.userId);
      if (result.reason === "timeout") throw new Error();
      allowed = result.success;
    } catch {
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message:
          "Webhook settings are temporarily unavailable. Try again shortly.",
      });
    }
  }
  if (!allowed)
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many webhook changes. Try again in a minute.",
    });
}

export const webhookAdministrator = protectedProcedure.use(
  async ({ ctx, next }) => {
    if (!canManageWebhooks(ctx)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Select a workspace where you are an owner or admin.",
      });
    }
    const result = await next();
    if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Webhook settings could not complete this request.",
      });
    }
    return result;
  },
);

/** Reject a stale settings view without using its input to select a tenant. */
function requireWorkspaceMatch(ctx: TRPCContext, expectedOrgId: string) {
  if (ctx.activeOrgId !== expectedOrgId) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Your workspace changed. Reload the page and try again.",
    });
  }
}

const webhookQuery = webhookAdministrator
  .input(z.object({ workspaceOrgId: uuid }))
  .use(({ ctx, input, next }) => {
    requireWorkspaceMatch(ctx, input.workspaceOrgId);
    return next();
  });

export const webhookMutation = webhookAdministrator
  .input(z.object({ expectedOrgId: uuid }))
  .use(async ({ ctx, input, next }) => {
    requireWorkspaceMatch(ctx, input.expectedOrgId);
    await enforceWebhookMutationLimit(ctx);
    return next();
  });

export const webhooksRouter = createTRPCRouter({
  access: webhookQuery.query(() => ({ allowed: true })),
  list: webhookQuery
    .input(z.object({ cursor: uuid.optional() }))
    .query(({ ctx, input }) => listSubscriptions(ctx, input.cursor)),
  create: webhookMutation
    .input(
      z.object({
        url: z
          .string()
          .trim()
          .max(2048)
          .refine(
            (url) => Boolean(parseOutboundUrl(url)),
            "Enter a public HTTPS URL.",
          ),
        events: z
          .array(webhookEventType)
          .min(1)
          .max(webhookEventTypes.length)
          .transform((events) => [...new Set(events)]),
      }),
    )
    .mutation(({ ctx, input }) => createSubscription(ctx, input)),
  rotate: webhookMutation
    .input(idInput)
    .mutation(({ ctx, input }) => rotateSubscription(ctx, input.id)),
  toggle: webhookMutation
    .input(idInput.extend({ active: z.boolean() }))
    .mutation(({ ctx, input }) =>
      toggleSubscription(ctx, input.id, input.active),
    ),
  remove: webhookMutation
    .input(idInput)
    .mutation(({ ctx, input }) => removeSubscription(ctx, input.id)),
  history: webhookQuery
    .input(
      z.object({
        subscriptionId: uuid,
        cursor: uuid.optional(),
      }),
    )
    .query(({ ctx, input }) =>
      listDeliveries(ctx, input.subscriptionId, input.cursor),
    ),
  retry: webhookMutation
    .input(idInput)
    .mutation(({ ctx, input }) => queueManualRetry(ctx, input.id)),
  slackStatus: webhookQuery.query(({ ctx }) => getSlackStatus(ctx)),
  saveSlack: webhookMutation
    .input(z.object({ url: z.string().trim().max(2048) }))
    .mutation(({ ctx, input }) => saveSlackWebhook(ctx, input.url)),
  testSlack: webhookMutation.mutation(({ ctx }) => testSlackWebhook(ctx)),
});
