// src/features/notifications/server/router.ts
// tRPC procedures for notification preferences and Slack webhook management.
//
// Procedures:
//   notifications.getPreferences         — get user's channel preference matrix
//   notifications.updatePreferences      — upsert supplied event preferences
//   notifications.patchPreferences       — upsert scoped channel preferences
//   notifications.updateSlackWebhook     — set/clear org Slack webhook (owner/admin only)
//   notifications.testSlackWebhook       — fire a test message to configured webhook

import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { withRLS } from "@/db/createDrizzleClient";
import { notificationPreferences } from "@/db/schema";
import type { SessionContext } from "@/db/rls";
import {
  DEFAULT_PREFERENCES,
  NOTIFICATION_EVENTS,
  type ChannelPreference,
} from "@/features/notifications/events";

import {
  webhookAdministrator,
  webhookMutation,
} from "@/features/webhooks/server/router";
import {
  getSlackStatus,
  saveSlackWebhook,
  testSlackWebhook,
} from "@/features/webhooks/server/slack";

// ─── Validators ───────────────────────────────────────────────────────────────

const channelPreferenceSchema = z.object({
  in_app: z.boolean(),
  email: z.boolean(),
  slack: z.boolean(),
});

const preferencesPatchSchema = z.partialRecord(
  z.enum(Object.values(NOTIFICATION_EVENTS)),
  channelPreferenceSchema.strict().partial(),
);

async function upsertPreferences(
  ctx: SessionContext,
  preferences: Record<string, Partial<ChannelPreference>>,
) {
  return withRLS(ctx, async (tx) => {
    // Merge within each supplied event before merging the event map.
    // Concurrent writes to the same channel use the last committed patch.
    await tx
      .insert(notificationPreferences)
      .values({ userId: ctx.userId, orgId: ctx.orgId, preferences })
      .onConflictDoUpdate({
        target: [notificationPreferences.userId, notificationPreferences.orgId],
        set: {
          preferences: sql`${notificationPreferences.preferences} || coalesce((
            select jsonb_object_agg(patch.key, coalesce(${notificationPreferences.preferences} -> patch.key, '{}'::jsonb) || patch.value)
            from jsonb_each(excluded.preferences) as patch
          ), '{}'::jsonb)`,
          updatedAt: sql`now()`,
        },
      });

    return { success: true };
  });
}

// ─── Router ───────────────────────────────────────────────────────────────────

export const notificationsRouter = createTRPCRouter({
  /**
   * Returns the current user's full channel preference matrix.
   * Merges their saved preferences over DEFAULT_PREFERENCES so unconfigured
   * event types always have a sensible value.
   */
  getPreferences: protectedProcedure.query(async ({ ctx }) => {
    return withRLS(ctx, async (tx) => {
      const row = await tx.query.notificationPreferences.findFirst({
        where: and(
          eq(notificationPreferences.userId, ctx.userId),
          eq(notificationPreferences.orgId, ctx.orgId),
        ),
        columns: { preferences: true },
      });

      const saved = (row?.preferences ?? {}) as Record<
        string,
        Partial<{ in_app: boolean; email: boolean; slack: boolean }>
      >;

      // Merge saved overrides onto defaults for every known event type
      const merged = Object.fromEntries(
        Object.entries(DEFAULT_PREFERENCES).map(([type, defaults]) => {
          const override = saved[type] ?? {};
          return [
            type,
            {
              in_app: override.in_app ?? defaults.in_app,
              email: override.email ?? defaults.email,
              slack: override.slack ?? defaults.slack,
            },
          ];
        }),
      );

      return { preferences: merged };
    });
  }),

  /** Upsert complete preferences for the events provided by the portal. */
  updatePreferences: rateLimitedProcedure
    .input(
      z.object({ preferences: z.record(z.string(), channelPreferenceSchema) }),
    )
    .mutation(({ ctx, input }) => upsertPreferences(ctx, input.preferences)),

  /** Upsert channel patches for this user's active workspace. */
  patchPreferences: rateLimitedProcedure
    .input(
      z.object({
        expectedOrgId: z.uuid(),
        preferences: preferencesPatchSchema,
      }),
    )
    .mutation(({ ctx, input }) => {
      if (input.expectedOrgId !== ctx.orgId) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Your workspace changed. Reload the page and try again.",
        });
      }

      return upsertPreferences(ctx, input.preferences);
    }),

  updateSlackWebhook: webhookMutation
    .input(z.object({ webhookUrl: z.string().trim().max(2048) }))
    .mutation(async ({ ctx, input }) => {
      await saveSlackWebhook(ctx, input.webhookUrl);
      return { success: true };
    }),
  testSlackWebhook: webhookMutation.mutation(({ ctx }) =>
    testSlackWebhook(ctx),
  ),
  getSlackStatus: webhookAdministrator.query(({ ctx }) => getSlackStatus(ctx)),
});
