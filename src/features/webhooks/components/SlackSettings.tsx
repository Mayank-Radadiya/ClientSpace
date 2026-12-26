"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc/client";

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
      className="border-border space-y-4 rounded-lg border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="slack-settings-heading" className="text-base font-semibold">
          Slack alerts
        </h2>
        {status.data && (
          <Badge variant={status.data.connected ? "success" : "outline"}>
            {status.data.connected ? "Connected" : "Disconnected"}
          </Badge>
        )}
      </div>
      {status.isPending ? (
        <div
          role="status"
          className="bg-muted h-16 animate-pulse rounded-md motion-reduce:animate-none"
        >
          <span className="sr-only">Checking Slack connection</span>
        </div>
      ) : status.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-destructive text-sm">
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
            className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"
          >
            <div className="min-w-0 space-y-2">
              <Label htmlFor="workspace-slack-webhook">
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
              />
            </div>
            <Button type="submit" disabled={busy || !url.trim()}>
              Save Slack webhook
            </Button>
          </form>
          {status.data?.connected && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void testUrl()}
              >
                {test.isPending ? "Sending…" : "Send test message"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void saveUrl("")}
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
