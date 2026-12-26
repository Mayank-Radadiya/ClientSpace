import { SlackSettings } from "./SlackSettings";
import { Subscriptions } from "./Subscriptions";

export function WebhookSettings({
  workspaceOrgId,
}: {
  workspaceOrgId: string;
}) {
  return (
    <div className="space-y-8">
      <header className="space-y-1.5">
        <h1 className="text-foreground text-2xl font-semibold">Webhooks</h1>
        <p className="text-muted-foreground text-sm">
          Send workspace events to Slack and to your own HTTPS endpoints.
        </p>
      </header>
      <SlackSettings workspaceOrgId={workspaceOrgId} />
      <Subscriptions workspaceOrgId={workspaceOrgId} />
    </div>
  );
}
