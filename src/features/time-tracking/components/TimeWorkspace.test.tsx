// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { expect, it, vi } from "vitest";
import { trpc, type RouterOutputs } from "@/lib/trpc/client";
import { TimeWorkspace } from "./TimeWorkspace";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

type EntryPage = RouterOutputs["timeTracking"]["listEntries"];
const entry = {
  id: "entry-1",
  projectId: "project-1",
  projectName: "Website",
  milestoneId: null,
  milestoneName: null,
  userId: "owner-1",
  description: "Project work",
  durationMinutes: 60,
  hourlyRateCents: 1500,
  currency: "USD",
  billable: true,
  billedInvoiceId: null,
  entryDate: "2030-01-10",
  amountCents: 1500,
} satisfies EntryPage["entries"][number];

it("clears conflicting selections and keeps the error after refreshing entries", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let billed = false;
  const message =
    "Some selected time was already billed. Refresh your selection.";
  const client = trpc.createClient({
    links: [
      () =>
        ({ op }) =>
          observable((sink) => {
            if (op.path === "timeTracking.convertToInvoice") {
              billed = true;
              sink.error(
                new TRPCClientError(message, {
                  result: {
                    error: {
                      code: -32009,
                      message,
                      data: { code: "CONFLICT", httpStatus: 409 },
                    },
                  },
                }),
              );
              return;
            }
            const page: EntryPage = {
              entries: [
                { ...entry, billedInvoiceId: billed ? "invoice-1" : null },
                {
                  ...entry,
                  id: "entry-2",
                  description: "Tiny entry",
                  amountCents: 0,
                  hourlyRateCents: 29,
                  durationMinutes: 1,
                },
              ],
              totalCount: 2,
              totals: {
                loggedMinutes: 61,
                billableMinutes: 61,
                nonBillableMinutes: 0,
                billableByCurrency: [],
                unbilledByCurrency: [],
              },
            };
            const data =
              op.path === "timeTracking.listProjects"
                ? { projects: [], hasMore: false }
                : page;
            sink.next({ result: { data } });
            sink.complete();
          }),
    ],
  });
  const findCheckbox = (description: string) =>
    container.querySelector<HTMLInputElement>(
      `input[type="checkbox"][aria-label^="Select ${description}"]`,
    );
  const findConvert = () =>
    [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Convert to draft invoice"),
    );

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(() =>
      root.render(
        <trpc.Provider client={client} queryClient={queryClient}>
          <QueryClientProvider client={queryClient}>
            <TimeWorkspace canManage scope="local-test" fontClassName="" />
          </QueryClientProvider>
        </trpc.Provider>,
      ),
    );
    await act(() =>
      vi.waitFor(() => expect(findCheckbox("Project work")).not.toBeNull()),
    );
    expect(findCheckbox("Tiny entry")?.disabled).toBe(true);
    await act(() => findCheckbox("Project work")?.click());
    expect(findConvert()).toBeDefined();
    await act(() => findConvert()?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(
          container.querySelector('a[href="/invoices/invoice-1"]'),
        ).not.toBeNull(),
      ),
    );
    expect(findCheckbox("Project work")).toBeNull();
    expect(findConvert()).toBeUndefined();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      message,
    );
  } finally {
    await act(() => root.unmount());
    queryClient.clear();
    container.remove();
    vi.unstubAllGlobals();
  }
});
