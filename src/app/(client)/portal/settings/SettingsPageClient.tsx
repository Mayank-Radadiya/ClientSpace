"use client";

import { type FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Lock, User } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import {
  EVENT_LABELS,
  NOTIFICATION_EVENTS,
} from "@/features/notifications/events";
import { updateProfileAction } from "@/features/settings/server/profileActions";
import { trpc } from "@/lib/trpc/client";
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

const emailEvents = [
  NOTIFICATION_EVENTS.ASSET_UPLOADED,
  NOTIFICATION_EVENTS.COMMENT_ADDED,
  NOTIFICATION_EVENTS.MILESTONE_COMPLETED,
  NOTIFICATION_EVENTS.MILESTONE_OVERDUE,
  NOTIFICATION_EVENTS.INVOICE_SENT,
  NOTIFICATION_EVENTS.INVOICE_PAID,
  NOTIFICATION_EVENTS.INVOICE_OVERDUE,
];

const notificationSaveError =
  "Couldn’t save your notification preference. Try again.";

function ProfileSettings({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("name", String(data.get("name") ?? "").trim());
    setError(null);

    startSave(async () => {
      const fallback = "Couldn’t update your profile. Try again.";
      try {
        const result = await updateProfileAction(data);
        if (result.success) {
          toast.success("Profile updated.");
          router.refresh();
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
      <div className="flex min-w-0 items-center gap-4">
        <Avatar className="h-16 w-16">
          <AvatarImage src={profile.avatarUrl ?? undefined} alt="" />
          <AvatarFallback className="text-lg">
            {(profile.name || profile.email).charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h2 className="font-semibold break-words">
            {profile.name || "Profile"}
          </h2>
          <p className="text-muted-foreground text-sm break-all">
            {profile.email}
          </p>
        </div>
      </div>
      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="profile-name">Full name</Label>
          <Input
            id="profile-name"
            name="name"
            autoComplete="name"
            defaultValue={profile.name}
            maxLength={100}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-phone">Phone</Label>
          <Input
            id="profile-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={profile.phone ?? ""}
            maxLength={30}
          />
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button type="submit" disabled={saving}>
        {saving ? "Saving…" : "Save profile"}
      </Button>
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

  return (
    <div className="space-y-4" aria-busy={query.isFetching || update.isPending}>
      <h2 className="font-semibold">Email notification preferences</h2>
      {query.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Loading notification preferences</span>
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      ) : query.isError ? (
        <div className="space-y-3">
          <p role="alert" className="text-destructive text-sm">
            Notification preferences couldn’t load.
          </p>
          <Button
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {query.isFetching ? "Retrying…" : "Try again"}
          </Button>
        </div>
      ) : (
        <>
          <ul className="divide-border divide-y">
            {emailEvents.map((event) => {
              const preference = query.data.preferences[event];
              if (!preference) return null;
              return (
                <li
                  key={event}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <Label htmlFor={event}>{EVENT_LABELS[event].label}</Label>
                  <Switch
                    id={event}
                    checked={preference.email}
                    disabled={update.isPending || query.isFetching}
                    onCheckedChange={(email) =>
                      update.mutate({
                        preferences: { [event]: { ...preference, email } },
                      })
                    }
                  />
                </li>
              );
            })}
          </ul>
          {update.isPending && (
            <p role="status" className="text-muted-foreground text-sm">
              Saving preference…
            </p>
          )}
          {update.isError && (
            <p role="alert" className="text-destructive text-sm">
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
    <div className="space-y-6">
      <Toaster richColors closeButton />
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <div className="flex flex-col gap-6 lg:flex-row">
        <nav
          aria-label="Settings sections"
          className="flex shrink-0 flex-wrap gap-1 lg:w-48 lg:flex-col"
        >
          {sections.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={section === key}
              onClick={() => setSection(key)}
              className={cn(
                "focus-visible:ring-ring flex items-center gap-2 rounded-lg px-2 py-2.5 text-sm font-medium transition-colors focus-visible:ring-2 lg:px-3",
                section === key
                  ? "portal-nav-active"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <Icon aria-hidden="true" className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>

        <div className="bg-card min-w-0 flex-1 rounded-xl border p-4 sm:p-6">
          <div hidden={section !== "profile"}>
            <ProfileSettings
              key={JSON.stringify([profile.name, profile.phone])}
              profile={profile}
            />
          </div>
          {section === "password" && (
            <div className="space-y-3">
              <h2 className="font-semibold">Password</h2>
              <Button asChild>
                <Link href="/update-password">Change password</Link>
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
