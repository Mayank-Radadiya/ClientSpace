// src/app/(dashboard)/settings/notifications/page.tsx
// Notification preference centre — lets users control which channels receive
// which notification types. Supports in-app, email, and Slack.

import { redirect } from "next/navigation";
import { createTRPCContext } from "@/lib/trpc/init";
import { appRouter } from "@/trpc/root";
import { canManageWebhooks } from "@/features/webhooks/server/router";
import { NotificationPreferenceCentre } from "@/features/notifications/components/NotificationPreferenceCentre";

export const metadata = { title: "Notification Preferences — Settings" };

export default async function NotificationSettingsPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  const caller = appRouter.createCaller(ctx);
  const manageSlack = canManageWebhooks(ctx);

  const [{ preferences }, { connected: slackConnected }] = await Promise.all([
    caller.notifications.getPreferences(),
    manageSlack ? caller.notifications.getSlackStatus() : { connected: false },
  ]);

  return (
    <NotificationPreferenceCentre
      workspaceOrgId={ctx.orgId}
      slackWorkspaceOrgId={manageSlack ? ctx.orgId : null}
      initialPreferences={preferences}
      slackConnected={slackConnected}
    />
  );
}
