const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Validate an explicitly confirmed reset and return its single database target. */
export function getResetTarget(
  args: readonly string[],
  env: {
    NODE_ENV?: string;
    DATABASE_URL?: string;
    CLIENTSPACE_ALLOW_REMOTE_RESET?: string;
  },
): URL {
  if (env.NODE_ENV === "production") {
    throw new Error("Database reset is disabled in production.");
  }
  if (!args.includes("--confirm-wipe")) {
    throw new Error("Database reset requires --confirm-wipe.");
  }

  let url: URL;
  try {
    url = new URL(env.DATABASE_URL ?? "");
  } catch {
    throw new Error("Database reset requires a valid DATABASE_URL.");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    url.hostname.includes(",") ||
    url.hostname.includes("%")
  ) {
    throw new Error("Database reset requires a single PostgreSQL host.");
  }
  if (
    !LOOPBACK_HOSTS.has(url.hostname.toLowerCase()) &&
    env.CLIENTSPACE_ALLOW_REMOTE_RESET !== "I_KNOW_THIS_IS_TEST"
  ) {
    throw new Error(
      "Database reset requires a loopback host or the test override.",
    );
  }
  return url;
}
