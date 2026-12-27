"use client";

import React, { useRef, useState, useTransition } from "react";
import Image from "next/image";
import { Camera, Check, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  updateProfileAction,
  uploadAvatarAction,
  removeAvatarAction,
} from "@/features/settings/server/profileActions";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  phone: string | null;
}

export function ProfileSettingsClient({ user }: { user: UserProfile }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUpdating, startUpdateTransition] = useTransition();
  const [isUploading, setIsUploading] = useState(false);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setIsUploading(true);
    try {
      const res = await uploadAvatarAction(formData);
      if (res.success) {
        toast.success("Profile photo updated.");
      } else {
        toast.error(res.error || "Failed to upload photo.");
      }
    } catch {
      toast.error("An error occurred during upload.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (confirm("Are you sure you want to remove your profile photo?")) {
      setIsUploading(true);
      try {
        const res = await removeAvatarAction();
        if (res.success) {
          toast.success("Profile photo removed.");
        } else {
          toast.error(res.error || "Failed to remove photo.");
        }
      } catch {
        toast.error("An error occurred.");
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleTriggerFileSelect = () => {
    fileInputRef.current?.click();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Display name is required.");
      toast.error("Display name is required.");
      return;
    }

    setNameError(null);
    setSaved(false);

    const formData = new FormData();
    formData.append("name", name);
    formData.append("phone", phone);

    startUpdateTransition(async () => {
      const res = await updateProfileAction(formData);
      if (res.success) {
        setSaved(true);
        toast.success("Profile updated.");
        setTimeout(() => setSaved(false), 3000);
      } else {
        toast.error(res.error || "Failed to update profile.");
      }
    });
  };

  const initials =
    name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  return (
    <div className="space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Profile
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage your personal details and profile photo.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="max-w-xl space-y-6" noValidate>
        {/* Avatar Section */}
        <section className="space-y-3">
          <Label className="text-foreground text-xs font-medium">
            Profile photo
          </Label>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={handleTriggerFileSelect}
              disabled={isUploading}
              aria-label="Change profile photo"
              className="group border-border bg-muted transition-control hover:border-border-strong focus-visible:ring-ring/70 focus-visible:ring-offset-background relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {user.avatarUrl ? (
                <Image
                  src={user.avatarUrl}
                  alt={user.name}
                  width={80}
                  height={80}
                  unoptimized
                  className="size-full object-cover transition-opacity group-hover:opacity-80"
                />
              ) : (
                <span className="bg-accent-blue-soft text-accent-blue flex size-full items-center justify-center text-xl font-semibold">
                  {initials}
                </span>
              )}
              {isUploading ? (
                <span className="bg-background/70 absolute inset-0 flex items-center justify-center">
                  <Loader2 className="text-foreground size-5 animate-spin" />
                </span>
              ) : (
                <span className="bg-background/75 text-foreground absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="size-5" aria-hidden="true" />
                </span>
              )}
            </button>

            <div className="space-y-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarChange}
                accept="image/png, image/jpeg, image/webp"
                className="sr-only"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleTriggerFileSelect}
                  disabled={isUploading}
                  className="pointer-coarse:min-h-11"
                >
                  Change photo
                </Button>
                {user.avatarUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleAvatarRemove}
                    disabled={isUploading}
                    className="text-danger hover:bg-danger-soft hover:text-danger pointer-coarse:min-h-11"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground text-xs">
                JPG, PNG, or WebP up to 3 MB.
              </p>
            </div>
          </div>
        </section>

        {/* Form Fields */}
        <div className="border-border space-y-5 border-t pt-6">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-medium">
              Email address
            </Label>
            <Input
              id="email"
              value={user.email}
              disabled
              className="bg-muted/50 text-muted-foreground cursor-not-allowed"
            />
            <p className="text-muted-foreground text-xs">
              Synced with your sign-in provider and cannot be edited here.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="name" className="text-xs font-medium">
              Display name
            </Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="Your name"
              required
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "profile-name-error" : undefined}
            />
            {nameError && (
              <p
                id="profile-name-error"
                role="alert"
                className="text-danger text-xs"
              >
                {nameError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone" className="text-xs font-medium">
              Phone number
            </Label>
            <Input
              id="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 415 555 2671"
              className="tabular-nums"
            />
          </div>
        </div>

        {/* Save Bar */}
        <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <div role="status" aria-live="polite" className="text-xs">
            {saved && (
              <span className="text-success inline-flex items-center gap-1.5 font-medium">
                <Check className="size-3.5" aria-hidden="true" />
                Changes saved
              </span>
            )}
          </div>
          <Button
            type="submit"
            disabled={isUpdating}
            className="pointer-coarse:min-h-11"
          >
            {isUpdating && (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            )}
            {isUpdating ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}
