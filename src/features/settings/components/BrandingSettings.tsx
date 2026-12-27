"use client";

import { useState, useTransition, useRef, useCallback } from "react";
import Image from "next/image";
import { Upload, X, Check, AlertCircle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  updateBrandingAction,
  uploadLogoAction,
  removeLogoAction,
} from "@/features/settings/server/brandingActions";
import { getContrastTextColor } from "@/features/portal/components/PortalThemeProvider";

// ─── Types ────────────────────────────────────────────────────────────────────

interface OrgBranding {
  name: string;
  brandName: string | null;
  logoUrl: string | null;
  logoMarkUrl: string | null;
  faviconUrl: string | null;
  accentColor: string | null;
  accentColorDark: string | null;
  poweredByHidden: boolean;
  customEmailFromName: string | null;
  customEmailDomain: string | null;
  customEmailVerified: boolean;
  plan: string;
}

interface BrandingSettingsProps {
  org: OrgBranding;
  orgId: string;
}

function rgbToHex(r: number, g: number, b: number) {
  return (
    "#" +
    [r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")
  );
}

const DEFAULT_BRAND_ACCENT = rgbToHex(37, 99, 235);
const LIGHT_CONTRAST_HEX = rgbToHex(255, 255, 255);
const DARK_CONTRAST_HEX = rgbToHex(26, 26, 26);

// ─── WCAG Contrast calculation ───────────────────────────────────────────────

function getRelativeLuminance(hex: string): number | null {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  if (full.length !== 6) return null;
  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const r = toLinear(parseInt(full.slice(0, 2), 16) / 255);
  const g = toLinear(parseInt(full.slice(2, 4), 16) / 255);
  const b = toLinear(parseInt(full.slice(4, 6), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastRatio(hex1: string, hex2: string): number | null {
  const l1 = getRelativeLuminance(hex1);
  const l2 = getRelativeLuminance(hex2);
  if (l1 === null || l2 === null) return null;
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

interface ContrastResult {
  ratio: number | null;
  label: string;
  variant: "success" | "warning" | "error";
}

function evaluateContrast(accentColor: string): ContrastResult {
  if (!accentColor.startsWith("#")) {
    return { ratio: null, label: "OKLCH color", variant: "success" };
  }
  const textColor = getContrastTextColor(accentColor);
  const ratio = getContrastRatio(
    accentColor,
    textColor === LIGHT_CONTRAST_HEX ? LIGHT_CONTRAST_HEX : DARK_CONTRAST_HEX,
  );
  if (ratio === null)
    return { ratio: null, label: "Invalid color", variant: "error" };
  if (ratio >= 4.5) return { ratio, label: "AA pass", variant: "success" };
  if (ratio >= 3.0)
    return { ratio, label: "Large text only", variant: "warning" };
  return { ratio, label: "Low contrast", variant: "error" };
}

// ─── Upload Zone ──────────────────────────────────────────────────────────────

function UploadZone({
  label,
  hint,
  currentUrl,
  variant,
  accept,
  onUploaded,
  onRemoved,
}: {
  label: string;
  hint: string;
  currentUrl: string | null;
  variant: "logo" | "logoMark" | "favicon";
  accept: string;
  onUploaded: (url: string) => void;
  onRemoved: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      setError(null);
      startTransition(async () => {
        const result = await uploadLogoAction(fd, variant);
        if (result.success && result.url) {
          onUploaded(result.url);
        } else {
          setError(result.error ?? "Upload failed");
        }
      });
    },
    [variant, onUploaded],
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="space-y-0.5">
        <Label className="text-foreground text-xs font-medium">{label}</Label>
        <p className="text-muted-foreground text-xs">{hint}</p>
      </div>

      {currentUrl ? (
        <div className="border-border bg-muted/35 flex items-center gap-3 rounded-xl border p-3 shadow-(--shadow-control)">
          <div className="border-border bg-background flex h-12 w-20 shrink-0 items-center justify-center rounded-lg border p-1.5">
            <Image
              src={currentUrl}
              alt={label}
              width={80}
              height={48}
              className="h-9 w-auto max-w-[72px] object-contain"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
            <Badge variant="success" size="sm">
              Uploaded
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-danger hover:bg-danger-soft hover:text-danger -ml-2 pointer-coarse:min-h-11"
              onClick={() => {
                startTransition(async () => {
                  await removeLogoAction(variant);
                  onRemoved();
                });
              }}
              disabled={isPending}
            >
              <X className="size-3" aria-hidden="true" />
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={cn(
            "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-5 text-center focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99]",
            isDragging
              ? "border-accent-blue bg-accent-blue-soft text-accent-blue"
              : "border-border-strong bg-muted/20 text-muted-foreground hover:border-accent-blue/60 hover:bg-accent-blue-soft/40 hover:text-foreground",
            isPending && "pointer-events-none opacity-55",
          )}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
        >
          {isPending ? (
            <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="size-4" aria-hidden="true" />
          )}
          <span className="text-xs font-medium">
            {isPending ? "Uploading…" : "Drop file or click to browse"}
          </span>
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />

      {error && (
        <p role="alert" className="text-danger flex items-center gap-1 text-xs">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

// ─── Live Portal Preview ──────────────────────────────────────────────────────

function PortalPreview({
  brandName,
  logoUrl,
  accentColor,
}: {
  brandName: string;
  logoUrl: string | null;
  accentColor: string;
}) {
  const textColor = getContrastTextColor(accentColor);

  return (
    <div className="border-border bg-background overflow-hidden rounded-xl border shadow-(--shadow-panel)">
      {/* Mock portal header */}
      <div className="bg-sidebar border-border flex min-w-0 items-center justify-between gap-3 border-b px-4 py-3">
        {logoUrl ? (
          <Image
            src={logoUrl}
            alt={brandName}
            width={100}
            height={28}
            className="h-6 w-auto max-w-[120px] shrink-0 object-contain"
          />
        ) : (
          <span className="text-foreground min-w-0 flex-1 truncate text-sm font-semibold">
            {brandName}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-2" aria-hidden="true">
          <div className="bg-muted h-2 w-10 rounded-full" />
          <div className="bg-muted h-2 w-8 rounded-full" />
        </div>
      </div>

      {/* Mock portal content */}
      <div className="bg-background space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span
            style={{ backgroundColor: accentColor, color: textColor }}
            className="inline-flex h-8 items-center rounded-md px-3.5 text-xs font-medium shadow-(--shadow-control)"
          >
            Approve files
          </span>
          <span
            style={{
              textDecorationColor: accentColor,
            }}
            className="text-foreground text-xs font-medium underline underline-offset-4"
          >
            View invoice
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
            <span>Project progress</span>
            <span>65%</span>
          </div>
          <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
            <div
              style={{ backgroundColor: accentColor, width: "65%" }}
              className="h-full rounded-full transition-[width] duration-200"
            />
          </div>
        </div>

        <div
          style={{
            boxShadow: `inset 2px 0 ${accentColor}`,
          }}
          className="bg-muted text-foreground rounded-md px-3 py-2 text-xs font-medium"
        >
          Overview
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function BrandingSettings({ org }: BrandingSettingsProps) {
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [brandName, setBrandName] = useState(org.brandName ?? "");
  const [accentColor, setAccentColor] = useState(
    org.accentColor ?? DEFAULT_BRAND_ACCENT,
  );
  const [accentColorInput, setAccentColorInput] = useState(
    org.accentColor ?? DEFAULT_BRAND_ACCENT,
  );
  const [poweredByHidden, setPoweredByHidden] = useState(org.poweredByHidden);
  const [customEmailFromName, setCustomEmailFromName] = useState(
    org.customEmailFromName ?? "",
  );
  const [logoUrl, setLogoUrl] = useState(org.logoUrl);
  const [logoMarkUrl, setLogoMarkUrl] = useState(org.logoMarkUrl);
  const [faviconUrl, setFaviconUrl] = useState(org.faviconUrl);

  const contrast = evaluateContrast(accentColor);
  const effectiveBrandName = brandName.trim() || org.name;

  const handleSave = () => {
    setSaved(false);
    setSaveError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("brandName", brandName);
      fd.set("accentColor", accentColor);
      fd.set("poweredByHidden", String(poweredByHidden));
      fd.set("customEmailFromName", customEmailFromName);
      const result = await updateBrandingAction(fd);
      if (result.success) {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      } else {
        setSaveError(result.error ?? "Save failed");
      }
    });
  };

  const syncColorInputs = (value: string) => {
    setAccentColorInput(value);
    if (
      /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(value) ||
      /oklch\(\s*[\d.]+%?\s+[\d.]+\s+[\d.]+\s*\)/i.test(value)
    ) {
      setAccentColor(value);
    }
  };

  return (
    <div className="space-y-8">
      {/* ─── Section 1: Logos ─────────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-foreground text-base font-semibold">
            Logo &amp; assets
          </h2>
          <p className="text-muted-foreground text-sm">
            Upload your agency logo. Clients see this in the portal header.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <UploadZone
            label="Primary logo"
            hint="PNG, SVG, or WebP up to 5 MB"
            currentUrl={logoUrl}
            variant="logo"
            accept="image/png,image/svg+xml,image/webp"
            onUploaded={(url) => setLogoUrl(url)}
            onRemoved={() => setLogoUrl(null)}
          />
          <UploadZone
            label="Logo mark"
            hint="Square icon for compact layouts"
            currentUrl={logoMarkUrl}
            variant="logoMark"
            accept="image/png,image/svg+xml,image/webp"
            onUploaded={(url) => setLogoMarkUrl(url)}
            onRemoved={() => setLogoMarkUrl(null)}
          />
          <UploadZone
            label="Favicon"
            hint="ICO, PNG, or SVG for browser tabs"
            currentUrl={faviconUrl}
            variant="favicon"
            accept="image/x-icon,image/png,image/svg+xml"
            onUploaded={(url) => setFaviconUrl(url)}
            onRemoved={() => setFaviconUrl(null)}
          />
        </div>
      </section>

      <hr className="border-border" />

      {/* ─── Section 2: Brand Colors ──────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-foreground text-base font-semibold">
            Brand color
          </h2>
          <p className="text-muted-foreground text-sm">
            Applied to primary actions and active navigation markers in the
            client portal while keeping panels neutral.
          </p>
        </div>

        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
            <Label htmlFor="colorInput" className="text-xs font-medium">
              Accent color
            </Label>
            <div className="flex min-w-0 items-center gap-2.5">
              <input
                id="colorPicker"
                type="color"
                aria-label="Pick brand accent color"
                value={
                  accentColor.startsWith("#")
                    ? accentColor
                    : DEFAULT_BRAND_ACCENT
                }
                onChange={(e) => {
                  setAccentColor(e.target.value);
                  setAccentColorInput(e.target.value);
                }}
                className="border-input bg-card h-9 w-12 shrink-0 cursor-pointer rounded-md border p-1 shadow-(--shadow-control)"
              />
              <Input
                id="colorInput"
                value={accentColorInput}
                onChange={(e) => syncColorInputs(e.target.value)}
                placeholder={`${DEFAULT_BRAND_ACCENT} or oklch(0.6 0.2 250)`}
                className="min-w-0 flex-1 font-mono text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={contrast.variant}>
                {contrast.label}
                {contrast.ratio ? ` (${contrast.ratio.toFixed(2)}:1)` : ""}
              </Badge>
            </div>
          </div>

          <div className="min-w-0 space-y-2">
            <span className="text-foreground block text-xs font-medium">
              Live portal preview
            </span>
            <PortalPreview
              brandName={effectiveBrandName}
              logoUrl={logoUrl}
              accentColor={accentColor}
            />
          </div>
        </div>
      </section>

      <hr className="border-border" />

      {/* ─── Section 3: Brand Name ────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-foreground text-base font-semibold">
            Portal display name
          </h2>
          <p className="text-muted-foreground text-sm">
            Shown in the portal header when no logo is uploaded. Defaults to
            your organization name.
          </p>
        </div>

        <div className="max-w-sm space-y-1.5">
          <Label htmlFor="brandName" className="text-xs font-medium">
            Display name
          </Label>
          <Input
            id="brandName"
            value={brandName}
            onChange={(e) => setBrandName(e.target.value.slice(0, 50))}
            placeholder={org.name}
            maxLength={50}
          />
          <p className="text-muted-foreground text-right text-xs tabular-nums">
            {brandName.length}/50
          </p>
        </div>
      </section>

      <hr className="border-border" />

      {/* ─── Section 4: Email Branding ────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-foreground text-base font-semibold">
            Email branding
          </h2>
          <p className="text-muted-foreground text-sm">
            Customize how your agency appears in outgoing emails. Configure a
            custom sending domain in Domain settings.
          </p>
        </div>

        <div className="max-w-md space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fromName" className="text-xs font-medium">
              From name
            </Label>
            <Input
              id="fromName"
              value={customEmailFromName}
              onChange={(e) => setCustomEmailFromName(e.target.value)}
              placeholder={org.name}
              maxLength={100}
            />
          </div>

          <div className="border-border bg-muted/40 space-y-1 rounded-xl border p-3.5">
            <p className="text-muted-foreground text-xs font-medium">
              Sender preview
            </p>
            <p className="text-foreground text-sm break-all">
              <span className="font-medium">
                {customEmailFromName.trim() || org.name}
              </span>{" "}
              <span className="text-muted-foreground font-mono text-xs">
                &lt;
                {org.customEmailVerified && org.customEmailDomain
                  ? `hello@${org.customEmailDomain}`
                  : "noreply@clientspace.qzz.io"}
                &gt;
              </span>
            </p>
          </div>

          {org.customEmailDomain && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={org.customEmailVerified ? "success" : "warning"}>
                {org.customEmailVerified
                  ? `${org.customEmailDomain} verified`
                  : `${org.customEmailDomain} — DNS pending`}
              </Badge>
            </div>
          )}
        </div>
      </section>

      <hr className="border-border" />

      {/* ─── Section 5: Portal Attribution ───────────────────────────────── */}
      <section className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-foreground text-base font-semibold">
            Portal attribution
          </h2>
          <p className="text-muted-foreground text-sm">
            Control ClientSpace attribution in the client portal footer.
          </p>
        </div>

        <label
          htmlFor="poweredByHidden"
          className="border-border bg-muted/25 hover:border-border-strong transition-control flex max-w-xl cursor-pointer items-start gap-3 rounded-xl border p-4"
        >
          <input
            type="checkbox"
            id="poweredByHidden"
            checked={poweredByHidden}
            onChange={(e) => setPoweredByHidden(e.target.checked)}
            className="accent-primary mt-0.5 size-4 shrink-0 rounded"
          />
          <div className="space-y-0.5">
            <span className="text-foreground block text-sm font-medium">
              Hide &quot;Powered by ClientSpace&quot; footer
            </span>
            <span className="text-muted-foreground block text-xs leading-relaxed">
              Removes the ClientSpace attribution link from your client portal
              footer.
            </span>
          </div>
        </label>
      </section>

      {/* ─── Save bar ─────────────────────────────────────────────────────── */}
      <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-5">
        <div role="status" aria-live="polite" className="text-sm">
          {saved && (
            <span className="text-success inline-flex items-center gap-1.5 text-xs font-medium">
              <Check className="size-3.5" aria-hidden="true" />
              Branding saved
            </span>
          )}
          {saveError && (
            <p
              role="alert"
              className="text-danger flex items-center gap-1.5 text-xs"
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              {saveError}
            </p>
          )}
        </div>

        <Button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className="min-w-32 pointer-coarse:min-h-11"
        >
          {isPending ? (
            <>
              <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
              Saving…
            </>
          ) : saved ? (
            <>
              <Check className="size-4" aria-hidden="true" />
              Saved
            </>
          ) : (
            "Save branding"
          )}
        </Button>
      </div>
    </div>
  );
}
