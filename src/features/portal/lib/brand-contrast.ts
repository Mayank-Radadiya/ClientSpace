// ─── Pure-JS sRGB → OKLab → OKLCH color math ─────────────────────────────────
// No external library — avoids bundle bloat and server/client hydration issues.

/** Parse a hex color (#rrggbb or #rgb) to [r,g,b] in [0,1] range. */
function hexToLinearRgb(hex: string): [number, number, number] | null {
  if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return null;
  const h = hex.slice(1);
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
  const m = color.match(/^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/i);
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

/**
 * Use the same in-gamut sRGB pair when previewing and rendering action labels.
 * Hover and focus styling keep these colors and change only elevation or outline.
 */
export function getBrandActionContrast(color: string) {
  const channels = linearChannels(color);
  if (!channels || !channels.every(Number.isFinite)) return null;
  const [r = 0, g = 0, b = 0] = channels;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const white = 1.05 / (luminance + 0.05);
  const black = (luminance + 0.05) / 0.05;
  const encode = (value: number) =>
    value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
  return {
    surface: color.startsWith("#")
      ? color
      : `color(srgb ${channels.map(encode).join(" ")})`,
    ink: white > black ? "#ffffff" : "#000000",
    ratio: Math.max(white, black),
  };
}
