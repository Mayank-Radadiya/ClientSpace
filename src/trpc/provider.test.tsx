// @vitest-environment jsdom

import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { TRPCProvider } from "./provider";
import { trpc } from "./client";

const ownerA = { userId: "user-a", orgId: "org-a", role: "owner" };
const ownerB = { ...ownerA, orgId: "org-b" };
const contracts = ["contracts", "list"];
const delayedKey = ["dashboard", "getMetrics"];

it("isolates prefetches, cancels old requests and discards caches across workspace, role and account changes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  let client!: QueryClient;
  const delayed = Promise.withResolvers<string>();
  const started = Promise.withResolvers<AbortSignal>();

  function Content() {
    client = useQueryClient();
    return (
      <p>{client.getQueryData<string>(contracts) ?? "No cached contracts"}</p>
    );
  }

  function render(scope: typeof ownerA | null) {
    return act(() =>
      root.render(
        <StrictMode>
          <TRPCProvider scope={scope}>
            <Content />
          </TRPCProvider>
        </StrictMode>,
      ),
    );
  }

  try {
    await render(ownerA);
    const clientA = client;
    await clientA.prefetchQuery({
      queryKey: contracts,
      queryFn: () => "Workspace A",
    });
    await render({ ...ownerA });
    expect(client).toBe(clientA);
    expect(container.textContent).toBe("Workspace A");

    const request = clientA.prefetchQuery({
      queryKey: delayedKey,
      queryFn: ({ signal }) => {
        started.resolve(signal);
        return delayed.promise;
      },
    });
    const signal = await started.promise;
    await render(ownerB);
    expect(client).not.toBe(clientA);
    expect(container.textContent).toBe("No cached contracts");
    expect(signal.aborted).toBe(true);
    expect(clientA.getQueryCache().getAll()).toHaveLength(0);

    await client.prefetchQuery({
      queryKey: delayedKey,
      queryFn: () => "B metrics",
    });
    delayed.resolve("Late A metrics");
    await request;
    expect(client.getQueryData(delayedKey)).toBe("B metrics");
    expect(clientA.getQueryData(delayedKey)).toBeUndefined();

    const clientB = client;
    await render({ ...ownerB, role: "member" });
    expect(client.getQueryData(delayedKey)).toBeUndefined();
    expect(clientB.getQueryCache().getAll()).toHaveLength(0);
    await client.prefetchQuery({
      queryKey: contracts,
      queryFn: () => "Private B",
    });
    const memberB = client;

    await render(null);
    expect(container.textContent).toBe("No cached contracts");
    expect(memberB.getQueryCache().getAll()).toHaveLength(0);
    await render({ ...ownerB, userId: "user-b", role: "member" });
    expect(container.textContent).toBe("No cached contracts");
    await render(ownerA);
    expect(container.textContent).toBe("No cached contracts");
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("aborts a pending tRPC hover prefetch at the transport when the workspace changes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const started = Promise.withResolvers<AbortSignal>();
  const fetch = vi.fn((_url: string, init?: RequestInit) => {
    const signal = init?.signal;
    if (!signal) throw new Error("Expected an abort signal for the prefetch");
    started.resolve(signal);
    return new Promise<Response>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    });
  });
  vi.stubGlobal("fetch", fetch);

  const root = createRoot(document.createElement("div"));
  let utils!: ReturnType<typeof trpc.useUtils>;
  function HoverLink() {
    utils = trpc.useUtils();
    return null;
  }
  function render(scope: typeof ownerA) {
    return act(() =>
      root.render(
        <TRPCProvider scope={scope}>
          <HoverLink />
        </TRPCProvider>,
      ),
    );
  }

  try {
    await render(ownerA);
    const request = utils.dashboard.getMetrics.prefetch();
    const signal = await started.promise;
    expect(signal.aborted).toBe(false);

    await render(ownerB);
    expect(signal.aborted).toBe(true);
    await request;
    expect(utils.dashboard.getMetrics.getData()).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
