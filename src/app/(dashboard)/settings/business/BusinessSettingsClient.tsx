"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import { Building2, Camera, Check, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import {
  uploadLogoAction,
  removeLogoAction,
} from "@/features/settings/server/brandingActions";

interface OrgDetails {
  id: string;
  name: string;
  logoUrl: string | null;
  address: string | null;
  taxNumber: string | null;
}

export function BusinessSettingsClient({
  org,
  isOwnerOrAdmin,
}: {
  org: OrgDetails;
  isOwnerOrAdmin: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();
  const [isUploading, setIsUploading] = useState(false);
  const [name, setName] = useState(org.name);
  const [address, setAddress] = useState(org.address || "");
  const [taxNumber, setTaxNumber] = useState(org.taxNumber || "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const updateMutation = trpc.organizations.updateBusiness.useMutation({
    onSuccess: () => {
      setSaved(true);
      toast.success("Business details updated.");
      utils.organizations.getEmailDomainStatus.invalidate();
      setTimeout(() => setSaved(false), 3000);
    },
    onError: (err) => {
      toast.error(err.message || "Failed to update details.");
    },
  });

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setIsUploading(true);
    try {
      const res = await uploadLogoAction(formData, "logo");
      if (res.success) {
        toast.success("Business logo updated.");
        window.location.reload();
      } else {
        toast.error(res.error || "Failed to upload logo.");
      }
    } catch {
      toast.error("An error occurred during upload.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleLogoRemove = async () => {
    if (confirm("Are you sure you want to remove your company logo?")) {
      setIsUploading(true);
      try {
        const res = await removeLogoAction("logo");
        if (res.success) {
          toast.success("Logo removed.");
          window.location.reload();
        } else {
          toast.error("Failed to remove logo.");
        }
      } catch {
        toast.error("An error occurred.");
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleTriggerFileSelect = () => {
    if (!isOwnerOrAdmin) return;
    fileInputRef.current?.click();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError("Company name is required.");
      toast.error("Company name is required.");
      return;
    }

    setNameError(null);
    setSaved(false);

    updateMutation.mutate({
      name,
      address: address || null,
      taxNumber: taxNumber || null,
    });
  };

  return (
    <div className="space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Business
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage your organization details, billing address, and tax settings
          for invoicing.
        </p>
      </header>

      {!isOwnerOrAdmin && (
        <div
          role="status"
          className="border-border bg-muted/50 text-muted-foreground rounded-lg border px-4 py-3 text-sm"
        >
          Only workspace owners and admins can edit business settings.
        </div>
      )}

      <form onSubmit={handleSubmit} className="max-w-xl space-y-6" noValidate>
        {/* Logo Section */}
        <section className="space-y-3">
          <Label className="text-foreground text-xs font-medium">
            Company logo
          </Label>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={handleTriggerFileSelect}
              disabled={!isOwnerOrAdmin || isUploading}
              aria-label="Upload company logo"
              className={cn(
                "group border-border bg-muted/40 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background relative flex h-20 w-40 shrink-0 items-center justify-center overflow-hidden rounded-xl border p-3 shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-default disabled:opacity-60",
                isOwnerOrAdmin
                  ? "hover:border-border-strong cursor-pointer active:scale-[0.99]"
                  : "cursor-default opacity-80",
              )}
            >
              {org.logoUrl ? (
                <Image
                  src={org.logoUrl}
                  alt={org.name}
                  width={160}
                  height={80}
                  unoptimized
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="text-muted-foreground flex flex-col items-center gap-1">
                  <Building2 className="size-5" aria-hidden="true" />
                  <span className="text-xs font-medium">No logo</span>
                </div>
              )}
              {isOwnerOrAdmin &&
                (isUploading ? (
                  <span className="bg-background/75 absolute inset-0 flex items-center justify-center">
                    <Loader2 className="text-foreground size-5 animate-spin" />
                  </span>
                ) : (
                  <span className="bg-background/75 text-foreground absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                    <Camera className="size-5" aria-hidden="true" />
                  </span>
                ))}
            </button>

            {isOwnerOrAdmin && (
              <div className="space-y-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleLogoChange}
                  accept="image/png, image/jpeg, image/webp, image/svg+xml"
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
                    Upload logo
                  </Button>
                  {org.logoUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleLogoRemove}
                      disabled={isUploading}
                      className="text-danger hover:bg-danger-soft hover:text-danger pointer-coarse:min-h-11"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  )}
                </div>
                <p className="text-muted-foreground text-xs">
                  PNG, JPG, WebP, or SVG up to 5 MB.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Inputs */}
        <div className="border-border space-y-5 border-t pt-6">
          <div className="space-y-1.5">
            <Label htmlFor="orgName" className="text-xs font-medium">
              Company name
            </Label>
            <Input
              id="orgName"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="Acme Creative Studio"
              required
              disabled={!isOwnerOrAdmin}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "business-name-error" : undefined}
            />
            {nameError && (
              <p
                id="business-name-error"
                role="alert"
                className="text-danger text-xs"
              >
                {nameError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="taxNumber" className="text-xs font-medium">
              Tax ID or VAT number
            </Label>
            <Input
              id="taxNumber"
              value={taxNumber}
              onChange={(e) => setTaxNumber(e.target.value)}
              placeholder="US-123456789"
              disabled={!isOwnerOrAdmin}
              className="font-mono text-sm tabular-nums"
            />
            <p className="text-muted-foreground text-xs">
              Printed on your generated PDF invoices.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="address" className="text-xs font-medium">
              Billing address
            </Label>
            <Textarea
              id="address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={"123 Studio Lane\nNew York, NY 10001"}
              rows={4}
              disabled={!isOwnerOrAdmin}
              className="min-h-24 resize-y"
            />
            <p className="text-muted-foreground text-xs">
              Physical address printed on invoice headers.
            </p>
          </div>
        </div>

        {/* Save Bar */}
        {isOwnerOrAdmin && (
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
              disabled={updateMutation.isPending}
              className="pointer-coarse:min-h-11"
            >
              {updateMutation.isPending && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              {updateMutation.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
