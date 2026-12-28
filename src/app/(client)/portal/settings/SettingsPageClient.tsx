"use client";

import { type FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Check, Loader2, Lock, User } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  EVENT_LABELS,
  NOTIFICATION_EVENTS,
} from "@/features/notifications/events";
import { updateProfileAction } from "@/features/settings/server/profileActions";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";

interface Profile {
  email: string;
  name: string;
  avatarUrl: string | null;
  phone: string | null;
}

const sections = [
  { key: "profile", label: "Profile", icon: User },
  { key: "password", label: "Password", icon: Lock },
  { key: "notifications", label: "Notifications", icon: Bell },
] as const;

const commentEvent = NOTIFICATION_EVENTS.COMMENT_ADDED;

const notificationSaveError =
  "Couldn’t save your notification preference. Try again.";

function ProfileSettings({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("name", String(data.get("name") ?? "").trim());
    setError(null);
    setSaved(false);

    startSave(async () => {
      const fallback = "Couldn’t update your profile. Try again.";
      try {
        const result = await updateProfileAction(data);
        if (result.success) {
          setSaved(true);
          toast.success("Profile updated.");
          router.refresh();
          setTimeout(() => setSaved(false), 3000);
          return;
        }
        const message = result.error ?? fallback;
        setError(message);
        toast.error(message);
      } catch {
        setError(fallback);
        toast.error(fallback);
      }
    });
  }

  return (
    <form onSubmit={saveProfile} aria-busy={saving} className="space-y-6">
      <div className="border-border flex min-w-0 items-center gap-4 border-b pb-5">
        <Avatar className="border-border size-14 shrink-0 border">
          <AvatarImage src={profile.avatarUrl ?? undefined} alt="" />
          <AvatarFallback className="bg-muted text-foreground text-base font-semibold">
            {(profile.name || profile.email).charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h2 className="text-foreground text-base font-semibold break-words">
            {profile.name || "Profile"}
          </h2>
          <p className="text-muted-foreground text-sm break-all">
            {profile.email}
          </p>
        </div>
      </div>

      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="profile-name" className="text-xs font-medium">
            Full name
          </Label>
          <Input
            id="profile-name"
            name="name"
            autoComplete="name"
            defaultValue={profile.name}
            maxLength={100}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profile-phone" className="text-xs font-medium">
            Phone
          </Label>
          <Input
            id="profile-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={profile.phone ?? ""}
            maxLength={30}
            className="tabular-nums"
          />
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}

      <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div role="status" aria-live="polite" className="text-xs">
          {saved && (
            <span className="text-success inline-flex items-center gap-1.5 font-medium">
              <Check className="size-3.5" aria-hidden="true" />
              Profile saved
            </span>
          )}
        </div>
        <Button
          type="submit"
          disabled={saving}
          className="pointer-coarse:min-h-11"
        >
          {saving && (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          )}
          {saving ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}

function NotificationSettings({ active }: { active: boolean }) {
  const query = trpc.notifications.getPreferences.useQuery(undefined, {
    enabled: active,
  });
  const utils = trpc.useUtils();
  const update = trpc.notifications.updatePreferences.useMutation({
    onSuccess: async (_result, { preferences }) => {
      await utils.notifications.getPreferences.cancel();
      utils.notifications.getPreferences.setData(
        undefined,
        (current) =>
          current && {
            preferences: { ...current.preferences, ...preferences },
          },
      );
      toast.success("Notification preference saved.");
    },
    onError: () => toast.error(notificationSaveError),
  });

  const preference = query.data?.preferences[commentEvent];

  return (
    <div className="space-y-4" aria-busy={query.isFetching || update.isPending}>
      <div className="border-border space-y-1 border-b pb-4">
        <h2 className="text-foreground text-base font-semibold">
          Email notification preferences
        </h2>
        <p className="text-muted-foreground text-sm">
          Email preferences for other client notifications aren’t available yet.
        </p>
      </div>

      {query.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Loading notification preferences</span>
          <Skeleton className="h-10 w-full" />
        </div>
      ) : query.isError ? (
        <div className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-lg border p-4">
          <p role="alert" className="text-danger text-sm">
            Notification preferences couldn’t load.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {query.isFetching ? "Retrying…" : "Try again"}
          </Button>
        </div>
      ) : (
        <>
          {preference && (
            <div className="border-border bg-muted/25 flex items-center justify-between gap-4 rounded-lg border px-4 py-3.5">
              <div className="min-w-0 space-y-0.5">
                <Label htmlFor={commentEvent} className="text-sm font-medium">
                  {EVENT_LABELS[commentEvent].label}
                </Label>
                <p className="text-muted-foreground text-xs">
                  {EVENT_LABELS[commentEvent].description}
                </p>
              </div>
              <Switch
                id={commentEvent}
                checked={preference.email}
                disabled={update.isPending || query.isFetching}
                onCheckedChange={(email) =>
                  update.mutate({
                    preferences: { [commentEvent]: { ...preference, email } },
                  })
                }
              />
            </div>
          )}
          {update.isPending && (
            <p role="status" className="text-muted-foreground text-xs">
              Saving preference…
            </p>
          )}
          {update.isError && (
            <p role="alert" className="text-danger text-xs">
              {notificationSaveError}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function SettingsPageClient({ profile }: { profile: Profile }) {
  const [section, setSection] =
    useState<(typeof sections)[number]["key"]>("profile");

  return (
    <div className="max-w-4xl space-y-6">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Settings
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage your profile details, password, and email notifications.
        </p>
      </header>

      <div className="flex flex-col gap-6 lg:flex-row">
        <nav
          aria-label="Settings sections"
          className="flex shrink-0 flex-wrap gap-1.5 lg:w-48 lg:flex-col lg:gap-1"
        >
          {sections.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={section === key}
              onClick={() => setSection(key)}
              className={cn(
                "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99] pointer-coarse:min-h-11",
                section === key
                  ? "portal-nav-active"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" /> {label}
            </button>
          ))}
        </nav>

        <div className="bg-card border-border min-w-0 flex-1 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6">
          <div hidden={section !== "profile"}>
            <ProfileSettings
              key={JSON.stringify([profile.name, profile.phone])}
              profile={profile}
            />
          </div>
          {section === "password" && (
            <div className="space-y-4">
              <div className="border-border space-y-1 border-b pb-4">
                <h2 className="text-foreground text-base font-semibold">
                  Password
                </h2>
                <p className="text-muted-foreground text-sm">
                  Update the password you use to sign in to your client portal.
                </p>
              </div>
              <Button asChild className="pointer-coarse:min-h-11">
                <Link href="/portal/update-password">Change password</Link>
              </Button>
            </div>
          )}
          <div hidden={section !== "notifications"}>
            <NotificationSettings active={section === "notifications"} />
          </div>
        </div>
      </div>
    </div>
  );
}
