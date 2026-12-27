export const DEFAULT_APP_ORIGIN = "https://clientspace.qzz.io";

/** Accept only absolute HTTP(S) deployment URLs and use their origin. */
export function parseAppOrigin(value: string | undefined): string | null {
  if (!value || !/^https?:\/\//i.test(value.trim())) return null;

  try {
    const url = new URL(value);
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    ) {
      return url.origin;
    }
  } catch {
    // Invalid deployment configuration falls back to the public app.
  }

  return null;
}

export function getAppOrigin(): string {
  return parseAppOrigin(process.env.NEXT_PUBLIC_APP_URL) ?? DEFAULT_APP_ORIGIN;
}

/** Resolve an internal app path against the validated first-party origin. */
export function getAppUrl(path: string): string {
  return getAppOrigin() + path;
}

/** Build the link that will leave the workspace in a client invitation email. */
export function getClientInviteUrl(token: string): string | null {
  const origin = parseAppOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (!origin) return null;

  const { hostname, protocol } = new URL(origin);
  const isLoopback =
    /^(?:localhost|.+\.localhost|127(?:\.\d+){3}|\[::1\])$/.test(hostname);
  if (!isLoopback && protocol !== "https:") return null;

  const url = new URL("/client/auth", isLoopback ? DEFAULT_APP_ORIGIN : origin);
  url.searchParams.set("token", token);
  return url.href;
}
