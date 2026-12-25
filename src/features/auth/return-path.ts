import { z } from "zod";

const base = "https://clientspace.invalid";
const unsafe = /[\\\p{Cc}]|%(?:25)*(?:2f|5c|0[\da-f]|1[\da-f]|7f)/iu;

const returnPathSchema = z
  .string()
  .max(2048)
  .refine((path) => {
    if (!path.startsWith("/") || path.startsWith("//") || unsafe.test(path)) {
      return false;
    }

    try {
      const url = new URL(path, base);
      return (
        url.origin === base &&
        !url.pathname.startsWith("//") &&
        !unsafe.test(decodeURIComponent(path))
      );
    } catch {
      return false;
    }
  });

/** Resolve an untrusted login return path to a same-origin path. */
export function getLoginReturnPath(value: unknown): string {
  const parsed = returnPathSchema.safeParse(value);
  return parsed.success ? parsed.data : "/dashboard";
}
