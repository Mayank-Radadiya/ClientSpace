import { redirect } from "next/navigation";
import { WebhookSettings } from "@/features/webhooks/components/WebhookSettings";
import { canManageWebhooks } from "@/features/webhooks/server/router";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Webhooks | Settings" };

export default async function WebhooksPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (ctx.role === "client") redirect("/portal");
  if (!canManageWebhooks(ctx)) redirect("/settings");

  return <WebhookSettings key={ctx.orgId} workspaceOrgId={ctx.orgId} />;
}
