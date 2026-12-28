import { QueryClient } from "@tanstack/react-query";

/**
 * Production QueryClient defaults — aggressive caching strategy.
 *
 * PHILOSOPHY: Data fetches ONCE on first visit, then serves from cache
 * on all subsequent navigations. The provider replaces this cache when the
 * authenticated workspace scope changes. Within a scope, mutations invalidate
 * affected data explicitly.
 *
 * staleTime: Infinity       — Data is NEVER considered stale automatically.
 *                             Queries only refetch when explicitly invalidated.
 * gcTime: 30min             — Unused cache entries garbage-collected after 30 min.
 *                             This is generous so navigating back to a page hours
 *                             later in long sessions still hits cache.
 * refetchOnWindowFocus: false — Don't refetch when user tabs back to the app.
 * refetchOnReconnect: false  — Don't refetch when network reconnects.
 * refetchOnMount: false      — Don't refetch when a component mounts if data
 *                             exists in cache. This is the key setting that
 *                             prevents navigation-triggered re-fetches.
 * retry: 1                  — Retry once on failure (default is 3, too noisy).
 */
export function getQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        refetchOnMount: false,
        retry: 1,
      },
    },
  });
}
