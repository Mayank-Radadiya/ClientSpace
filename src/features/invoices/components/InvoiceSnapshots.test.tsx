// @vitest-environment jsdom

import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { trpc, type RouterOutputs } from "@/lib/trpc/client";
import type { ListedInvoice } from "../lib/invoice-list";
import { InvoiceCollection } from "./InvoiceCollection";
import { InvoiceDetailPageClient } from "./InvoiceDetailPageClient";

const { refresh, updateInvoiceStatus } = vi.hoisted(() => ({
  refresh: vi.fn(),
  updateInvoiceStatus: vi.fn(),
}));

const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../server/actions", () => ({
  updateInvoiceStatus,
  bulkUpdateInvoiceStatus: vi.fn(),
  deleteInvoices: vi.fn(),
}));

const now = new Date("2026-01-01T00:00:00Z");
const draft: ListedInvoice = {
  id: "11111111-1111-4111-8111-111111111111",
  orgId: "22222222-2222-4222-8222-222222222222",
  clientId: "33333333-3333-4333-8333-333333333333",
  projectId: null,
  number: 17,
  status: "draft",
  dueDate: null,
  currency: "USD",
  amountCents: 12500,
  taxRateBasisPoints: 0,
  pdfUrl: null,
  pdfStatus: "pending",
  pdfGeneratedAt: null,
  createdAt: now,
  updatedAt: now,
  client: {
    id: "33333333-3333-4333-8333-333333333333",
    companyName: "Example client",
    contactName: null,
    email: "client@example.test",
  },
};
const sent = { ...draft, status: "sent" } satisfies ListedInvoice;
const ready = { ...sent, pdfStatus: "ready" } satisfies ListedInvoice;

const listKey = getQueryKey(trpc.invoices.list, {}, "query");
const detailKey = getQueryKey(trpc.invoices.byId, { id: draft.id }, "query");
const newerCacheTimestamp = now.getTime() + 60000;

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;
const trpcClient = trpc.createClient({ links: [] });

function render(node: ReactNode) {
  root.render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    </trpc.Provider>,
  );
}

function findButton(text: string) {
  return [...container.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === text,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  refresh.mockReset();
  updateInvoiceStatus.mockReset().mockResolvedValue({ success: true });
  queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  queryClient.clear();
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("refreshes the collection after marking an invoice sent and stops polling once the server PDF is ready", async () => {
  const renderCollection = (invoice: ListedInvoice) =>
    render(<InvoiceCollection userRole="owner" invoices={[invoice]} />);
  queryClient.setQueryData(listKey, { items: [draft] });
  refresh.mockImplementationOnce(() => renderCollection(sent));

  await act(() => renderCollection(draft));
  expect(
    container.querySelector('[aria-label="PDF being prepared"]'),
  ).toBeNull();
  await act(() => vi.advanceTimersByTime(3000));
  expect(refresh).not.toHaveBeenCalled();

  const markSent = container.querySelector<HTMLButtonElement>(
    '[aria-label="Mark as sent INV-17"]',
  );
  expect(markSent).not.toBeNull();
  await act(() => markSent?.click());
  expect(updateInvoiceStatus).toHaveBeenCalledWith({
    invoiceId: draft.id,
    status: "sent",
  });
  expect(refresh).toHaveBeenCalledOnce();
  expect(
    container.querySelector('[aria-label="Mark paid INV-17"]'),
  ).not.toBeNull();
  expect(
    container.querySelector('[aria-label="PDF being prepared"]'),
  ).not.toBeNull();

  await act(() => {
    queryClient.setQueryData(
      listKey,
      { items: [draft] },
      { updatedAt: newerCacheTimestamp },
    );
  });
  expect(
    container.querySelector('[aria-label="Mark as sent INV-17"]'),
  ).toBeNull();

  refresh.mockImplementationOnce(() => renderCollection(ready));
  await act(() => vi.advanceTimersByTime(3000));
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(
    container.querySelector('[aria-label="PDF being prepared"]'),
  ).toBeNull();
  await act(() => vi.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("keeps the detail sent and unlocks download from the server even when the browser cache has a newer draft timestamp", async () => {
  const detail = (
    invoice: ListedInvoice,
  ): RouterOutputs["invoices"]["byId"] => ({
    ...invoice,
    lineItems: [],
    notes: null,
  });
  const renderDetail = (invoice: ListedInvoice) =>
    render(
      <InvoiceDetailPageClient
        invoiceId={invoice.id}
        invoice={detail(invoice)}
        canManage
      />,
    );
  queryClient.setQueryData(detailKey, detail(draft));
  const refetchQueries = vi.spyOn(queryClient, "refetchQueries");
  refresh.mockImplementationOnce(() => renderDetail(sent));

  await act(() => renderDetail(draft));
  expect(findButton("Mark as sent")).toBeDefined();
  await act(() => findButton("Mark as sent")?.click());
  expect(refresh).toHaveBeenCalledOnce();
  expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
  expect(refetchQueries).not.toHaveBeenCalled();
  expect(findButton("Mark as sent")).toBeUndefined();
  expect(container.textContent).toContain("Preparing PDF");
  expect(findButton("Download PDF")).toBeUndefined();

  await act(() => {
    queryClient.setQueryData(detailKey, detail(draft), {
      updatedAt: newerCacheTimestamp,
    });
  });
  expect(findButton("Mark as sent")).toBeUndefined();
  expect(container.textContent).toContain("Preparing PDF");

  refresh.mockImplementationOnce(() => renderDetail(ready));
  await act(() => vi.advanceTimersByTime(3000));
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(findButton("Download PDF")).toBeDefined();
  expect(findButton("Mark as sent")).toBeUndefined();
  expect(container.textContent).not.toContain("Preparing PDF");
  await act(() => vi.advanceTimersByTime(6000));
  expect(refresh).toHaveBeenCalledTimes(2);
});
