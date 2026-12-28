"use client";

// NotificationPreferenceCentre
// ─────────────────────────────────────────────────────────────────────────────
// Full-page preference matrix for controlling which notification channels
// are active for each event type. Groups events by category (Invoices, Assets…).
//
// Features:
//   - Grouped event matrix with channel toggle switches
//   - Autosave on toggle (debounced 800ms) — no submit button needed
//   - Slack integration: connect / test / disconnect webhook
//   - Accessible: aria-labels on all toggles, focus-visible ring

import { useEffect, useRef, useState } from "react";
import { Bell, CheckCircle2, Loader2, Mail, Slack } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  EVENT_LABELS,
  DEFAULT_PREFERENCES,
  type NotificationEventType,
  type ChannelPreference,
} from "@/features/notifications/events";

// ─── Types ────────────────────────────────────────────────────────────────────

type PrefsMap = Record<string, ChannelPreference>;
type PrefsPatch = Partial<
  Record<NotificationEventType, Partial<ChannelPreference>>
>;

function mergePatches(earlier: PrefsPatch, later: PrefsPatch): PrefsPatch {
  const merged = { ...earlier };
  for (const type of Object.keys(later) as NotificationEventType[]) {
    merged[type] = { ...merged[type], ...later[type] };
  }
  return merged;
}

type Props = {
  initialPreferences: PrefsMap;
  workspaceOrgId: string;
  slackConnected: boolean;
  slackWorkspaceOrgId: string | null;
};

// ─── Channel metadata ─────────────────────────────────────────────────────────

const CHANNELS: {
  key: keyof ChannelPreference;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "in_app", label: "In-app", Icon: Bell },
  { key: "email", label: "Email", Icon: Mail },
  { key: "slack", label: "Slack", Icon: Slack },
];

// Group events by category for the matrix UI
const CATEGORIES = Array.from(
  new Set(Object.values(EVENT_LABELS).map((e) => e.category)),
);

function getEventsByCategory(category: string): NotificationEventType[] {
  return (
    Object.entries(EVENT_LABELS) as [
      NotificationEventType,
      (typeof EVENT_LABELS)[NotificationEventType],
    ][]
  )
    .filter(([, meta]) => meta.category === category)
    .map(([type]) => type);
}

// ─── Preference matrix component ──────────────────────────────────────────────

export function NotificationPreferenceCentre(props: Props) {
  return <WorkspacePreferenceCentre key={props.workspaceOrgId} {...props} />;
}

function WorkspacePreferenceCentre({
  initialPreferences,
  workspaceOrgId,
  slackConnected,
  slackWorkspaceOrgId,
}: Props) {
  const utils = trpc.useUtils();
  const [prefs, setPrefs] = useState<PrefsMap>(initialPreferences);
  const [saveState, setSaveState] = useState<"idle" | "pending" | "failed">(
    "idle",
  );
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [slackUrl, setSlackUrl] = useState("");
  const [isSlackConnected, setIsSlackConnected] = useState(slackConnected);
  const queue = useRef({
    pending: {} as PrefsPatch,
    timer: null as ReturnType<typeof setTimeout> | null,
    inFlight: false,
    failed: false,
    active: true,
  });
  const updatePrefs = trpc.notifications.patchPreferences.useMutation();

  useEffect(() => {
    const current = queue.current;
    current.active = true;
    return () => {
      current.active = false;
      if (current.timer) clearTimeout(current.timer);
    };
  }, []);

  const updateSlack = trpc.notifications.updateSlackWebhook.useMutation({
    gcTime: 0,
    onSuccess: (_result, input) => {
      const connected = Boolean(input.webhookUrl.trim());
      utils.webhooks.slackStatus.setData(
        { workspaceOrgId: input.expectedOrgId },
        { connected },
      );
      toast.success(connected ? "Slack connected!" : "Slack disconnected.");
      setIsSlackConnected(connected);
      setSlackUrl("");
    },
    onError: (err) => toast.error(`Slack error: ${err.message}`),
  });

  const testSlack = trpc.notifications.testSlackWebhook.useMutation({
    onSuccess: () => toast.success("Test message sent to Slack!"),
    onError: (err) => toast.error(`Test failed: ${err.message}`),
  });

  async function flushPreferences() {
    const current = queue.current;
    if (!current.active || current.inFlight || current.failed) return;
    if (!Object.keys(current.pending).length) return;

    const patch = current.pending;
    current.pending = {};
    current.inFlight = true;
    setSaveState("pending");
    try {
      await updatePrefs.mutateAsync({
        expectedOrgId: workspaceOrgId,
        preferences: patch,
      });
    } catch {
      if (!current.active) return;
      current.pending = mergePatches(patch, current.pending);
      current.failed = true;
      setSaveState("failed");
      return;
    } finally {
      current.inFlight = false;
    }
    if (!current.active) return;
    if (!Object.keys(current.pending).length) {
      setSavedAt(new Date());
      setSaveState("idle");
    } else if (!current.timer) {
      void flushPreferences();
    }
  }

  function handleToggle(
    type: NotificationEventType,
    channel: keyof ChannelPreference,
    value: boolean,
  ) {
    setPrefs((previous) => ({
      ...previous,
      [type]: {
        ...(previous[type] ?? DEFAULT_PREFERENCES[type]),
        [channel]: value,
      },
    }));
    const current = queue.current;
    current.pending = mergePatches(current.pending, {
      [type]: { [channel]: value },
    });
    if (current.failed) return;

    if (current.timer) clearTimeout(current.timer);
    setSaveState("pending");
    current.timer = setTimeout(() => {
      current.timer = null;
      void flushPreferences();
    }, 800);
  }

  function retryPreferences() {
    const current = queue.current;
    if (current.timer) clearTimeout(current.timer);
    current.timer = null;
    current.failed = false;
    void flushPreferences();
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Notification preferences
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Choose which events notify you and through which channels.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {saveState === "pending" && (
            <span
              role="status"
              className="text-muted-foreground flex items-center gap-1.5 text-xs"
            >
              <Loader2 className="h-3 w-3 motion-safe:animate-spin" /> Saving…
            </span>
          )}
          {saveState === "failed" && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="text-destructive">
                Couldn’t save preferences.
              </span>
              <Button size="sm" variant="outline" onClick={retryPreferences}>
                Retry
              </Button>
            </div>
          )}
          {saveState === "idle" && savedAt && (
            <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="text-success h-3 w-3" />
              Saved{" "}
              {savedAt.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
        </div>
      </div>

      {/* Matrix per category */}
      {CATEGORIES.map((category) => {
        const events = getEventsByCategory(category);
        return (
          <div key={category} className="rounded-xl border">
            {/* Category header */}
            <div className="border-b px-5 py-3">
              <h2 className="text-sm font-semibold">{category}</h2>
            </div>

            {/* Channel header row */}
            <div className="bg-muted/30 grid grid-cols-[1fr_repeat(3,_64px)] border-b px-5 py-2">
              <span className="text-muted-foreground text-xs font-medium">
                Event
              </span>
              {CHANNELS.map(({ key, label, Icon }) => (
                <div key={key} className="flex flex-col items-center gap-0.5">
                  <Icon className="text-muted-foreground h-3.5 w-3.5" />
                  <span className="text-muted-foreground text-xs font-medium">
                    {label}
                  </span>
                </div>
              ))}
            </div>

            {/* Event rows */}
            {events.map((type, idx) => {
              const meta = EVENT_LABELS[type];
              const current = prefs[type] ?? DEFAULT_PREFERENCES[type];
              const isLast = idx === events.length - 1;

              return (
                <div
                  key={type}
                  className={cn(
                    "grid grid-cols-[1fr_repeat(3,_64px)] items-center px-5 py-3",
                    !isLast && "border-b",
                  )}
                >
                  <div>
                    <p className="text-sm font-medium">{meta.label}</p>
                    <p className="text-muted-foreground text-xs">
                      {meta.description}
                    </p>
                  </div>

                  {CHANNELS.map(({ key }) => {
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-center"
                      >
                        <Switch
                          id={`pref-${type}-${key}`}
                          checked={current[key]}
                          onCheckedChange={(val) =>
                            handleToggle(type, key, val)
                          }
                          aria-label={`${meta.label} via ${key}`}
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}

      {/* ─── Slack Integration ─────────────────────────────────────────────── */}
      {slackWorkspaceOrgId && (
        <div className="rounded-xl border">
          <div className="border-b px-5 py-4">
            <div className="flex items-center gap-2">
              <Slack className="h-4 w-4" />
              <h2 className="text-sm font-semibold">Slack integration</h2>
              <Badge
                variant={isSlackConnected ? "secondary" : "outline"}
                className="ml-auto"
              >
                {isSlackConnected ? "Connected" : "Not connected"}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Post notification events to a Slack channel via an Incoming
              Webhook. Slack messages contain only the notification title and a
              link — no financial data or PII.
            </p>
          </div>

          <div className="space-y-4 px-5 py-4">
            {isSlackConnected ? (
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    testSlack.mutate({ expectedOrgId: slackWorkspaceOrgId })
                  }
                  disabled={testSlack.isPending}
                  id="slack-test-btn"
                >
                  {testSlack.isPending ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 motion-safe:animate-spin" />
                  ) : null}
                  Send test message
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() =>
                    updateSlack.mutate({
                      expectedOrgId: slackWorkspaceOrgId,
                      webhookUrl: "",
                    })
                  }
                  disabled={updateSlack.isPending}
                  id="slack-disconnect-btn"
                >
                  Disconnect
                </Button>
              </div>
            ) : (
              <div className="flex items-end gap-3">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="slack-webhook-url" className="text-xs">
                    Incoming Webhook URL
                  </Label>
                  <Input
                    id="slack-webhook-url"
                    type="url"
                    placeholder="https://hooks.slack.com/services/T.../B.../..."
                    value={slackUrl}
                    onChange={(e) => setSlackUrl(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() =>
                    updateSlack.mutate({
                      expectedOrgId: slackWorkspaceOrgId,
                      webhookUrl: slackUrl,
                    })
                  }
                  disabled={
                    updateSlack.isPending ||
                    !slackUrl.startsWith("https://hooks.slack.com/")
                  }
                  id="slack-connect-btn"
                >
                  {updateSlack.isPending ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 motion-safe:animate-spin" />
                  ) : null}
                  Connect
                </Button>
              </div>
            )}

            <p className="text-muted-foreground text-xs">
              Create a webhook at{" "}
              <a
                href="https://api.slack.com/messaging/webhooks"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                api.slack.com/messaging/webhooks
              </a>
              .
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
