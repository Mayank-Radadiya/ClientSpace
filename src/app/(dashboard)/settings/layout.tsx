import { canManageWebhooks } from "@/features/webhooks/server/router";
import { createTRPCContext } from "@/lib/trpc/init";
import { SettingsNavigation } from "@/features/settings/components/SettingsNavigation";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await createTRPCContext();

  return (
    <SettingsNavigation role={ctx?.role} showWebhooks={canManageWebhooks(ctx)}>
      {children}
    </SettingsNavigation>
  );
}
