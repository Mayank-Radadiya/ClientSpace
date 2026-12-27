import { SlackSettings } from "./SlackSettings";
import { Subscriptions } from "./Subscriptions";

export function WebhookSettings({
  workspaceOrgId,
}: {
  workspaceOrgId: string;
}) {
  return (
    <div className="space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Webhooks
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Send workspace events to Slack and to your own HTTPS endpoints.
        </p>
      </header>
      <SlackSettings workspaceOrgId={workspaceOrgId} />
      <Subscriptions workspaceOrgId={workspaceOrgId} />
    </div>
  );
}
