// src/lib/supabase/server.ts
// Server client for Server Components, Server Actions, and Route Handlers.
// Uses the anon key — all queries are subject to RLS.
//
// Generic over Database so all query results carry full type inference.
// Never memoize this across requests — each call gets a fresh cookie store.

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/db/database.types";

const readOnlyFetch: typeof fetch = (input, init) => {
  const method =
    init?.method ?? (input instanceof Request ? input.method : "GET");
  // getUser can rotate expired tokens even when the cookie store is read-only.
  if (method !== "GET") {
    return Promise.resolve(
      Response.json(
        { message: "A current session is required." },
        { status: 401 },
      ),
    );
  }
  return fetch(input, init);
};

/** Create a Supabase client for the current request's auth cookies. */
export async function createClient({ readOnly = false } = {}) {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: readOnly ? { fetch: readOnlyFetch } : undefined,
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          if (readOnly) return;
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    },
  );
}
