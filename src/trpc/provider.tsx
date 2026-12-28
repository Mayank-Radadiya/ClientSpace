"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { trpc } from "./client";
import { getQueryClient } from "@/lib/trpc/query-client";
import superjson from "superjson";

type WorkspaceScope = {
  userId: string;
  orgId: string;
  role: string;
};

export function TRPCProvider({
  children,
  scope,
}: {
  children: React.ReactNode;
  scope?: WorkspaceScope | null;
}) {
  const key = scope
    ? JSON.stringify([scope.userId, scope.orgId, scope.role])
    : "public";

  return <ScopedProvider key={key}>{children}</ScopedProvider>;
}

function ScopedProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(getQueryClient);
  const [lifetime] = useState(() => new AbortController());
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Dev Strict Mode replays effects on the same provider instance.
      queueMicrotask(() => {
        if (mounted.current) return;
        void queryClient.cancelQueries();
        lifetime.abort();
        queryClient.clear();
      });
    };
  }, [lifetime, queryClient]);

  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        httpBatchLink({
          url: "/api/trpc",
          transformer: superjson,
          fetch: (url, options) =>
            fetch(url, {
              ...options,
              // Imperative prefetches also belong to this scope's lifetime.
              signal: options?.signal
                ? AbortSignal.any([options.signal, lifetime.signal])
                : lifetime.signal,
            }),
        }),
      ],
    }),
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <Suspense>{children}</Suspense>
      </QueryClientProvider>
    </trpc.Provider>
  );
}
