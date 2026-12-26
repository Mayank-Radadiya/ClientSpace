import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { TimeoutError, withTimeout } from "@/lib/auth/timeout";

/** Validate the current user, optionally using only the existing access token. */
export const getUser = cache(async (mode?: "read-only") => {
  try {
    const supabase = await createClient({ readOnly: mode === "read-only" });
    const {
      data: { user },
    } = await withTimeout(
      supabase.auth.getUser(),
      5000,
      "supabase.auth.getUser",
    );

    return user;
  } catch (error) {
    if (error instanceof TimeoutError) {
      console.error("[getUser] Timeout while fetching user:", error.message);
      return null;
    }

    // Rethrow Next.js dynamic server errors so Next can correctly switch to dynamic rendering
    if (
      error &&
      typeof error === "object" &&
      "digest" in error &&
      error.digest === "DYNAMIC_SERVER_USAGE"
    ) {
      throw error;
    }

    console.error("[getUser] Failed to fetch user:", error);
    return null;
  }
});
