"use client";

import React, { useRef, useState, useTransition } from "react";
import { Camera, Trash2, User, Loader2 } from "lucide-react";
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

  // Avatar upload handler
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setIsUploading(true);
    try {
      const res = await uploadAvatarAction(formData);
      if (res.success) {
        toast.success("Profile photo updated!");
      } else {
        toast.error(res.error || "Failed to upload photo.");
      }
    } catch {
      toast.error("An error occurred during upload.");
    } finally {
      setIsUploading(false);
    }
  };

  // Avatar remove handler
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

  // Save profile details
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Name is required.");
      return;
    }

    const formData = new FormData();
    formData.append("name", name);
    formData.append("phone", phone);

    startUpdateTransition(async () => {
      const res = await updateProfileAction(formData);
      if (res.success) {
        toast.success("Profile updated successfully!");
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
    <div className="space-y-6">
      <div className="border-b border-[var(--inv-divider)] pb-4">
        <h2 className="font-display text-lg font-bold text-[var(--inv-text-primary)]">
          Profile Settings
        </h2>
        <p className="mt-1 text-xs text-[var(--inv-text-muted)]">
          Manage your personal details and avatar.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="max-w-xl space-y-6">
        {/* Avatar Section */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-[var(--inv-text-muted)] uppercase">
            Profile Photo
          </Label>
          <div className="flex items-center gap-6">
            <div
              className="group relative cursor-pointer"
              onClick={handleTriggerFileSelect}
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-20 w-20 rounded-2xl border border-[var(--inv-divider)] object-cover transition-opacity group-hover:opacity-75"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-linear-to-br from-indigo-500 to-purple-600 text-2xl font-bold text-white transition-opacity group-hover:opacity-75">
                  {initials}
                </div>
              )}
              {isUploading ? (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50">
                  <Loader2 className="h-5 w-5 animate-spin text-white" />
                </div>
              ) : (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="h-5 w-5 text-white" />
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarChange}
                accept="image/png, image/jpeg, image/webp"
                className="hidden"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleTriggerFileSelect}
                  disabled={isUploading}
                  className="h-8 rounded-lg text-xs"
                >
                  Change Photo
                </Button>
                {user.avatarUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleAvatarRemove}
                    disabled={isUploading}
                    className="h-8 rounded-lg text-xs text-red-500 hover:bg-red-500/10 hover:text-red-600"
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-[10px] text-[var(--inv-text-muted)]">
                JPG, PNG or WEBP. Max size 3MB.
              </p>
            </div>
          </div>
        </div>

        {/* Inputs */}
        <div className="space-y-4">
          {/* Email (Read-only) */}
          <div className="space-y-1.5">
            <Label
              htmlFor="email"
              className="text-xs font-semibold text-[var(--inv-text-muted)]"
            >
              Email Address
            </Label>
            <Input
              id="email"
              value={user.email}
              disabled
              className="inv-input-focus h-11 cursor-not-allowed rounded-xl border-[var(--inv-input-border)] bg-[var(--inv-input-bg)] text-sm text-[var(--inv-text-primary)] opacity-60"
            />
            <p className="text-[10px] text-[var(--inv-text-muted)]">
              Email cannot be changed (synced with auth provider).
            </p>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <Label
              htmlFor="name"
              className="text-xs font-semibold text-[var(--inv-text-muted)]"
            >
              Display Name *
            </Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              required
              className="inv-input-focus h-11 rounded-xl border-[var(--inv-input-border)] bg-[var(--inv-input-bg)] text-sm text-[var(--inv-text-primary)]"
            />
          </div>

          {/* Phone */}
          <div className="space-y-1.5">
            <Label
              htmlFor="phone"
              className="text-xs font-semibold text-[var(--inv-text-muted)]"
            >
              Phone Number
            </Label>
            <Input
              id="phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +14155552671"
              className="inv-input-focus h-11 rounded-xl border-[var(--inv-input-border)] bg-[var(--inv-input-bg)] text-sm text-[var(--inv-text-primary)]"
            />
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end border-t border-[var(--inv-divider)] pt-4">
          <Button
            type="submit"
            disabled={isUpdating}
            className="text-primary-foreground h-10 rounded-xl bg-[var(--inv-accent-primary)] px-6 text-sm font-bold hover:bg-[var(--inv-accent-hover)]"
          >
            {isUpdating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Changes
          </Button>
        </div>
      </form>
    </div>
  );
}
