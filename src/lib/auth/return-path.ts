import { z } from "zod";

const base = "https://clientspace.invalid";
const unsafe = /[\\\p{Cc}]|%(?:25)*(?:2f|5c|0[\da-f]|1[\da-f]|7f)/iu;
const maxPathLength = 2048;
const returnPathSchema = z.string().max(maxPathLength);

/** Encode the delimiter in a validated path for a Next.js action redirect. */
export function serializeReturnPath(path: string): string {
  return path.replaceAll(";", "%3B");
}

/** Resolve an untrusted login return path for use in a redirect header. */
export function parseReturnPath(value: unknown): string | null {
  const parsed = returnPathSchema.safeParse(value);
  if (!parsed.success) return null;

  const path = parsed.data;
  if (!path.startsWith("/") || path.startsWith("//") || unsafe.test(path)) {
    return null;
  }

  try {
    const url = new URL(path, base);
    if (
      url.origin !== base ||
      url.pathname.startsWith("//") ||
      unsafe.test(decodeURIComponent(path))
    ) {
      return null;
    }

    // Next.js uses a semicolon to delimit the location and redirect type.
    const normalized = url.href.slice(base.length);
    return serializeReturnPath(normalized).length <= maxPathLength
      ? normalized
      : null;
  } catch {
    return null;
  }
}

/** Preserve an inherited browser fragment when the destination has none. */
export function withLoginFragment(path: string, fragment: string): string {
  return !path.includes("#") && fragment.startsWith("#")
    ? path + fragment
    : path;
}
