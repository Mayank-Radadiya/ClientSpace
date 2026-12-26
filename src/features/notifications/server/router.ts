// src/features/notifications/server/router.ts
// tRPC procedures for notification preferences and Slack webhook management.
//
// Procedures:
//   notifications.getPreferences         — get user's channel preference matrix
//   notifications.updatePreferences      — upsert the preference matrix
//   notifications.updateSlackWebhook     — set/clear org Slack webhook (owner/admin only)
//   notifications.testSlackWebhook       — fire a test message to configured webhook

import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import { withRLS } from "@/db/createDrizzleClient";
import { notificationPreferences } from "@/db/schema";
import { DEFAULT_PREFERENCES } from "@/features/notifications/events";

// eslint-disable-next-line boundaries/element-types -- Legacy Slack routes share the webhook authorization and rate limiter.
import {
  webhookAdministrator,
  webhookMutation,
} from "@/features/webhooks/server/router";
// eslint-disable-next-line boundaries/element-types -- Legacy Slack routes use the same stored destination as webhook settings.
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

const preferencesMapSchema = z.record(z.string(), channelPreferenceSchema);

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

  /**
   * Upserts the user's channel preference matrix.
   * Partial updates are supported — only provided keys are changed.
   */
  updatePreferences: protectedProcedure
    .input(z.object({ preferences: preferencesMapSchema }))
    .mutation(async ({ ctx, input }) => {
      return withRLS(ctx, async (tx) => {
        const existing = await tx.query.notificationPreferences.findFirst({
          where: and(
            eq(notificationPreferences.userId, ctx.userId),
            eq(notificationPreferences.orgId, ctx.orgId),
          ),
          columns: { id: true, preferences: true },
        });

        if (existing) {
          // Merge new preferences over the existing ones
          const merged = {
            ...(existing.preferences as Record<string, unknown>),
            ...input.preferences,
          };
          await tx
            .update(notificationPreferences)
            .set({ preferences: merged, updatedAt: new Date() })
            .where(eq(notificationPreferences.id, existing.id));
        } else {
          await tx.insert(notificationPreferences).values({
            userId: ctx.userId,
            orgId: ctx.orgId,
            preferences: input.preferences,
          });
        }

        return { success: true };
      });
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
