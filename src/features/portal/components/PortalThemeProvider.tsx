"use client";

import { useEffect, type CSSProperties } from "react";

export interface PortalTheme {
  accentColor: string | null;
  accentColorDark: string | null;
  logoUrl: string | null;
  logoMarkUrl: string | null;
  brandName: string;
  poweredByHidden: boolean;
  faviconUrl: string | null;
}

// ─── Pure-JS sRGB → OKLab → OKLCH color math ─────────────────────────────────
// No external library — avoids bundle bloat and server/client hydration issues.

/** Parse a hex color (#rrggbb or #rgb) to [r,g,b] in [0,1] range. */
function hexToLinearRgb(hex: string): [number, number, number] | null {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  if (full.length !== 6) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  // sRGB → linear
  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return [toLinear(r), toLinear(g), toLinear(b)];
}

/** Parse oklch(L C H) string to { l, c, h }. Returns null on failure. */
function parseOklch(color: string): { l: number; c: number; h: number } | null {
  const m = color.match(/oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)\s*\)/i);
  if (!m) return null;
  const m1 = m[1] ?? "";
  const m2 = m[2] ?? "";
  const m3 = m[3] ?? "";
  const l = m1.endsWith("%") ? parseFloat(m1) / 100 : parseFloat(m1);
  return { l, c: parseFloat(m2), h: parseFloat(m3) };
}

// Inverse OKLab transform, clamped to the sRGB display gamut before measuring contrast.
function linearChannels(color: string) {
  const parsed = parseOklch(color);
  if (!parsed) return hexToLinearRgb(color);
  const { l, c, h } = parsed;
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((channel) => Math.max(0, Math.min(channel, 1)));
}

/** Return the higher contrast of black and white in the format used by the settings preview. */
export function getContrastTextColor(color: string) {
  const [r = 0, g = 0, b = 0] = linearChannels(color) ?? [];
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const channel =
    1.05 / (luminance + 0.05) > (luminance + 0.05) / 0.05 ? 255 : 0;
  return "#" + channel.toString(16).padStart(2, "0").repeat(3);
}

export function PortalThemeProvider({
  theme,
  children,
}: {
  theme: PortalTheme;
  children: React.ReactNode;
}) {
  const light = theme.accentColor;
  const dark = theme.accentColorDark ?? light;
  // The messages view reads these properties from the root after hydration.
  useEffect(() => {
    const root = document.documentElement.style;
    if (light) root.setProperty("--portal-accent", light);
    if (dark) root.setProperty("--portal-accent-dark", dark);
    return () => {
      root.removeProperty("--portal-accent");
      root.removeProperty("--portal-accent-dark");
    };
  }, [light, dark]);

  const style = {
    "--brand-light": light ?? undefined,
    "--brand-dark": dark ?? undefined,
    "--brand-light-ink": light ? getContrastTextColor(light) : undefined,
    "--brand-dark-ink": dark ? getContrastTextColor(dark) : undefined,
  } as CSSProperties;
  return (
    <div
      className="portal-shell bg-background text-foreground flex min-h-dvh min-w-0 flex-col"
      style={style}
    >
      {children}
    </div>
  );
}
