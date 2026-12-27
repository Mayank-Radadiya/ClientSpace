import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

function declarations(selector: string) {
  const start = css.indexOf(selector + " {");
  if (start < 0) throw new Error(`Missing theme ${selector}`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    Array.from(block.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, key, value]) => [
      key!,
      value!.trim(),
    ]),
  );
}

function luminance(color: string) {
  // For achromatic OKLab, linear R, G and B all equal L cubed.
  const neutral = /^oklch\(([\d.]+) 0 0\)$/.exec(color);
  if (neutral) return Number(neutral[1]) ** 3;
  if (!/^#[\da-f]{6}$/i.test(color))
    throw new Error(`Unexpected color ${color}`);
  return [0.2126, 0.7152, 0.0722].reduce((total, weight, index) => {
    const offset = 1 + index * 2;
    const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return (
      total +
      weight *
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}

const surfaces = [
  "background",
  "card",
  "popover",
  "sidebar",
  "muted",
  "secondary",
  "accent",
  "sidebar-accent",
];
const inks = [
  "foreground",
  "muted-foreground",
  "link",
  "success",
  "warning",
  "danger",
  "info",
];
const controls = [
  "control",
  "ring",
  "primary",
  "primary-hover",
  "sidebar-ring",
  "chart-1",
];
const pairs = [
  ...surfaces.map((surface) => [
    surface === "background" ? "foreground" : `${surface}-foreground`,
    surface,
  ]),
  ["background", "foreground"],
  ["muted-foreground", "success-soft"],
  ["muted-foreground", "danger-soft"],
  ["muted-foreground", "warning-soft"],
  ["foreground", "success-soft"],
  ["foreground", "danger-soft"],
  ["foreground", "warning-soft"],
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary-hover"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["success-foreground", "success"],
  ["warning-foreground", "warning"],
  ["destructive-foreground", "destructive"],
  ["success", "success-soft"],
  ["warning", "warning-soft"],
  ["danger", "danger-soft"],
  ["inv-status-sent", "inv-surface"],
  ["pd-status-hold", "pd-status-hold-bg"],
  ["pd-status-progress", "pd-status-progress-bg"],
  ["pd-status-done", "pd-status-done-bg"],
  ["pd-status-overdue", "pd-status-overdue-bg"],
  ["pd-status-warning", "pd-status-warning-bg"],
  ["ld-cta-text", "ld-cta-bg"],
  ["ld-muted", "ld-bg"],
];

for (const mode of ["light", "dark"]) {
  describe(`${mode} theme contrast`, () => {
    const tokens = {
      ...declarations(":root"),
      ...(mode === "dark" ? declarations(".dark") : {}),
      ...declarations(":where(:root, .dark)"),
      ...declarations(".landing"),
    };
    function resolve(name: string): number {
      const value = tokens[name];
      if (!value) throw new Error(`Missing --${name}`);
      const alias = /^var\(--([\w-]+)\)$/.exec(value);
      return alias ? resolve(alias[1]!) : luminance(value);
    }
    function check(ink: string, surface: string, minimum: number) {
      const a = resolve(ink);
      const b = resolve(surface);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      expect(ratio, `${ink} on ${surface}`).toBeGreaterThanOrEqual(minimum);
    }
    it.each(surfaces)("supports text and controls on %s", (surface) => {
      for (const ink of inks) check(ink, surface, 4.5);
      for (const control of controls) check(control, surface, 3);
    });
    it.each(surfaces)("keeps blue accents readable on %s", (surface) => {
      check("accent-blue", surface, 4.5);
    });
    it.each(pairs)("%s on %s meets AA", (ink, surface) => {
      check(ink!, surface!, 4.5);
    });
    it("keeps the switch thumb visible in both states", () => {
      for (const track of ["primary", "control"])
        check("primary-foreground", track, 3);
    });
  });
}
