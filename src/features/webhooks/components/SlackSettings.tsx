"use client";

import { useRef, useState, type FormEvent } from "react";
import { Loader2, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";

export function SlackSettings({ workspaceOrgId }: { workspaceOrgId: string }) {
  const utils = trpc.useUtils();
  const status = trpc.webhooks.slackStatus.useQuery({ workspaceOrgId });
  const save = trpc.webhooks.saveSlack.useMutation({ gcTime: 0 });
  const test = trpc.webhooks.testSlack.useMutation();
  const [url, setUrl] = useState("");
  const submitting = useRef(false);
  const busy = save.isPending || test.isPending;

  async function saveUrl(destination: string) {
    if (submitting.current) return;
    submitting.current = true;
    try {
      await save.mutateAsync({
        url: destination,
        expectedOrgId: workspaceOrgId,
      });
      utils.webhooks.slackStatus.setData(
        { workspaceOrgId },
        {
          connected: Boolean(destination),
        },
      );
      setUrl("");
      toast.success(
        destination ? "Slack webhook saved." : "Slack webhook cleared.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Slack settings could not be saved.",
      );
    } finally {
      save.reset();
      submitting.current = false;
    }
  }

  function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (url.trim()) void saveUrl(url.trim());
  }

  async function testUrl() {
    if (submitting.current) return;
    submitting.current = true;
    try {
      await test.mutateAsync({ expectedOrgId: workspaceOrgId });
      toast.success("Test message sent to Slack.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Slack could not receive the test message.",
      );
    } finally {
      submitting.current = false;
    }
  }

  return (
    <section
      aria-labelledby="slack-settings-heading"
      className="border-border bg-card space-y-4 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="bg-accent-blue-soft text-accent-blue flex size-9 shrink-0 items-center justify-center rounded-lg">
            <MessageSquare className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="slack-settings-heading"
              className="text-foreground text-sm font-semibold"
            >
              Slack alerts
            </h2>
            <p className="text-muted-foreground text-xs">
              Post workspace notifications to a Slack channel.
            </p>
          </div>
        </div>
        {status.data && (
          <Badge variant={status.data.connected ? "success" : "outline"}>
            {status.data.connected ? "Connected" : "Disconnected"}
          </Badge>
        )}
      </div>

      {status.isPending ? (
        <div role="status" className="space-y-2.5">
          <Skeleton className="h-4 w-44" />
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-36" />
          </div>
          <span className="sr-only">Checking Slack connection</span>
        </div>
      ) : status.isError ? (
        <div className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-lg border p-4">
          <p role="alert" className="text-danger text-sm">
            Could not load the Slack connection.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void status.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <>
          <form
            onSubmit={onSave}
            className="grid gap-2.5 sm:grid-cols-[1fr_auto] sm:items-end"
          >
            <div className="min-w-0 space-y-1.5">
              <Label
                htmlFor="workspace-slack-webhook"
                className="text-xs font-medium"
              >
                Slack incoming webhook URL
              </Label>
              <Input
                id="workspace-slack-webhook"
                type="password"
                inputMode="url"
                autoComplete="off"
                maxLength={2048}
                value={url}
                placeholder={
                  status.data?.connected
                    ? "Enter a new URL to replace it"
                    : "https://hooks.slack.com/services/…"
                }
                disabled={busy}
                onChange={(event) => setUrl(event.target.value)}
                className="font-mono text-sm"
              />
            </div>
            <Button
              type="submit"
              disabled={busy || !url.trim()}
              className="pointer-coarse:min-h-11"
            >
              {save.isPending && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              Save Slack webhook
            </Button>
          </form>

          {status.data?.connected && (
            <div className="border-border flex flex-wrap gap-2 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void testUrl()}
                className="pointer-coarse:min-h-11"
              >
                {test.isPending && (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                {test.isPending ? "Sending…" : "Send test message"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void saveUrl("")}
                className="text-danger hover:bg-danger-soft hover:text-danger pointer-coarse:min-h-11"
              >
                Clear Slack webhook
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
