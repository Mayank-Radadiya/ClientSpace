// src/lib/supabase/server.ts
// Server client for Server Components, Server Actions, and Route Handlers.
// Uses the anon key — all queries are subject to RLS.
//
// Generic over Database so all query results carry full type inference.
// Never memoize this across requests — each call gets a fresh cookie store.

import {
  combineChunks,
  createServerClient,
  isChunkLike,
  stringFromBase64URL,
} from "@supabase/ssr";
import { cookies } from "next/headers";
import { z } from "zod";
import type { Database } from "@/db/database.types";

const readOnlySession = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number(),
});

function isInvalidOrExpiredSessionCookie(value: string): boolean {
  try {
    const json = value.startsWith("base64-")
      ? stringFromBase64URL(value.slice("base64-".length))
      : value;
    const session = readOnlySession.safeParse(JSON.parse(json));
    return !session.success || session.data.expires_at * 1000 <= Date.now();
  } catch {
    return true;
  }
}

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
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const authCookie = readOnly
    ? `sb-${new URL(url).hostname.split(".")[0]}-auth-token`
    : undefined;

  return createServerClient<Database>(
    url,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: readOnly ? { fetch: readOnlyFetch } : undefined,
      cookieOptions: authCookie ? { name: authCookie } : undefined,
      cookies: {
        async getAll() {
          const all = cookieStore.getAll();
          if (!authCookie) return all;

          const session = await combineChunks(
            authCookie,
            (name) => all.find((cookie) => cookie.name === name)?.value,
          );
          // Avoid SDK decoding errors and refreshes that cannot persist.
          if (session && isInvalidOrExpiredSessionCookie(session)) {
            return all.filter(({ name }) => !isChunkLike(name, authCookie));
          }
          return all;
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
