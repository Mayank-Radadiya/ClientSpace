import { z } from "zod";

const base = "https://clientspace.invalid";
const unsafe = /[\\\p{Cc}]|%(?:25)*(?:2f|5c|0[\da-f]|1[\da-f]|7f)/iu;
const home = "/dashboard";
const maxPathLength = 2048;
const returnPathSchema = z.string().max(maxPathLength);

/** Encode the delimiter in a validated path for a Next.js action redirect. */
export function serializeReturnPath(path: string): string {
  return path.replaceAll(";", "%3B");
}

/** Resolve an untrusted login return path for use in a redirect header. */
export function getLoginReturnPath(value: unknown): string {
  const parsed = returnPathSchema.safeParse(value);
  if (!parsed.success) return home;

  const path = parsed.data;
  if (!path.startsWith("/") || path.startsWith("//") || unsafe.test(path)) {
    return home;
  }

  try {
    const url = new URL(path, base);
    if (
      url.origin !== base ||
      url.pathname.startsWith("//") ||
      unsafe.test(decodeURIComponent(path))
    ) {
      return home;
    }

    // Next.js uses a semicolon to delimit the location and redirect type.
    const serialized = serializeReturnPath(url.href.slice(base.length));
    return serialized.length <= maxPathLength ? serialized : home;
  } catch {
    return home;
  }
}
