// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { observable } from "@trpc/server/observable";
import { expect, it, vi } from "vitest";
import { trpc } from "@/lib/trpc/client";
import { getQueryClient } from "@/lib/trpc/query-client";
import { WebhookSettings } from "./WebhookSettings";

const orgA = "10000000-0000-4000-8000-000000000001";
const orgB = "10000000-0000-4000-8000-000000000002";

it("never shows the previous workspace's endpoints or Slack status when switching", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const queryClient = getQueryClient();
  const releaseB = Promise.withResolvers<void>();
  let requestOrgId = orgA;
  const client = trpc.createClient({
    links: [
      () =>
        ({ op }) =>
          observable((sink) => {
            const org = requestOrgId;
            const connected = org === orgA;
            const data =
              op.path === "webhooks.slackStatus"
                ? { connected }
                : {
                    items: [
                      {
                        id: org,
                        active: true,
                        url: connected
                          ? "https://a.example.test"
                          : "https://b.example.test",
                        events: ["file.approved"],
                      },
                    ],
                  };
            void (connected ? Promise.resolve() : releaseB.promise).then(() => {
              sink.next({ result: { data } });
              sink.complete();
            });
          }),
    ],
  });

  function render(workspaceOrgId: string) {
    const scope = { workspaceOrgId };
    return act(() =>
      root.render(
        <trpc.Provider client={client} queryClient={queryClient}>
          <QueryClientProvider client={queryClient}>
            <WebhookSettings key={workspaceOrgId} {...scope} />
          </QueryClientProvider>
        </trpc.Provider>,
      ),
    );
  }

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await render(orgA);
    await act(() =>
      vi.waitFor(() =>
        expect(container.textContent).toContain("a.example.test"),
      ),
    );
    expect(container.textContent).toContain("Connected");
    requestOrgId = orgB;
    await render(orgB);
    expect(container.textContent).not.toContain("a.example.test");
    expect(container.textContent).not.toContain("Connected");
    await act(() => releaseB.resolve());
    await act(() =>
      vi.waitFor(() =>
        expect(container.textContent).toContain("b.example.test"),
      ),
    );
    expect(container.textContent).toContain("Disconnected");
  } finally {
    await act(() => root.unmount());
    queryClient.clear();
    container.remove();
    vi.unstubAllGlobals();
  }
});
