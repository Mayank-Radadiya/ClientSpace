// @vitest-environment jsdom

import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { getQueryKey } from "@trpc/react-query";
import { observable } from "@trpc/server/observable";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { trpc, type RouterOutputs } from "@/trpc/client";
import type { ListedInvoice } from "../lib/invoice-list";
import { InvoicePreview } from "./InvoicePreview";
import { InvoiceCollection } from "./InvoiceCollection";
import { InvoiceDetailPageClient } from "./InvoiceDetailPageClient";

const { refresh, push, updateInvoiceStatus, copyRequest, toast } = vi.hoisted(
  () => ({
    refresh: vi.fn(),
    push: vi.fn(),
    updateInvoiceStatus: vi.fn(),
    copyRequest: vi.fn<(input: unknown) => Promise<{ id: string }>>(),
    toast: { success: vi.fn(), error: vi.fn() },
  }),
);

const router = { refresh, push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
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
const trpcClient = trpc.createClient({
  links: [
    () =>
      ({ op }) =>
        observable((observer) => {
          if (op.path !== "invoices.duplicateInvoice") {
            observer.error(
              new TRPCClientError(`Unexpected procedure: ${op.path}`),
            );
            return;
          }
          void copyRequest(op.input).then(
            (data) => {
              observer.next({ result: { data } });
              observer.complete();
            },
            (error: Error) => observer.error(TRPCClientError.from(error)),
          );
        }),
  ],
});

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
  push.mockReset();
  copyRequest.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
  updateInvoiceStatus.mockReset().mockResolvedValue({ success: true });
  queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

const copyId = "44444444-4444-4444-8444-444444444444";

function renderCopySurface(surface: "list" | "detail", canManage = true) {
  return render(
    surface === "list" ? (
      <InvoiceCollection
        userRole={canManage ? "owner" : "member"}
        invoices={[draft]}
      />
    ) : (
      <InvoiceDetailPageClient
        invoiceId={draft.id}
        invoice={{ ...draft, lineItems: [], notes: null }}
        canManage={canManage}
      />
    ),
  );
}

it.each([
  ["draft", "Draft"],
  ["sent", "Sent"],
  ["paid", "Paid"],
  ["overdue", "Overdue"],
] as const)("shows the invoice lifecycle at %s", async (status, label) => {
  await act(() =>
    render(
      <InvoiceDetailPageClient
        invoiceId={draft.id}
        invoice={{ ...draft, status, lineItems: [], notes: null }}
        canManage={false}
      />,
    ),
  );
  expect(
    container.querySelector(
      '[aria-label="Invoice lifecycle"] [aria-current="step"]',
    )?.textContent,
  ).toContain(label);
});

it("shows retry without a lifecycle when the invoice is unavailable", async () => {
  await act(() =>
    render(
      <InvoiceDetailPageClient
        invoiceId={draft.id}
        invoice={null}
        canManage={false}
      />,
    ),
  );
  expect(findButton("Retry")).toBeDefined();
  expect(
    container.querySelector('[aria-label="Invoice lifecycle"]'),
  ).toBeNull();
});

it("opens the copied editor from the invoice row menu", async () => {
  copyRequest.mockResolvedValue({ id: copyId });
  await act(() => renderCopySurface("list"));
  const trigger = container.querySelector(
    '[aria-label="Open actions for INV-17"]',
  );
  expect(trigger).not.toBeNull();
  await act(() =>
    trigger?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    ),
  );
  const action = [
    ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((item) => item.textContent?.trim() === "Duplicate invoice");
  expect(action).toBeDefined();
  await act(() => action?.click());
  expect(copyRequest).toHaveBeenCalledExactlyOnceWith({ id: draft.id });
  expect(push).toHaveBeenCalledExactlyOnceWith(`/invoices/${copyId}/edit`);
  expect(toast.success).toHaveBeenCalledOnce();
});

it.each(["list", "detail"] as const)(
  "guards rapid duplicate clicks from the %s button",
  async (surface) => {
    let finish!: (value: { id: string }) => void;
    copyRequest.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(() => renderCopySurface(surface));
    const button = findButton("Duplicate invoice");
    expect(button).toBeDefined();
    await act(() => {
      button?.click();
      button?.click();
    });
    expect(button?.disabled).toBe(true);
    expect(copyRequest).toHaveBeenCalledExactlyOnceWith({ id: draft.id });
    expect(push).not.toHaveBeenCalled();
    await act(() => finish({ id: copyId }));
    expect(push).toHaveBeenCalledExactlyOnceWith(`/invoices/${copyId}/edit`);
    expect(toast.success).toHaveBeenCalledOnce();
  },
);

it("reports a failed copy and lets the user retry", async () => {
  copyRequest.mockRejectedValue(new Error("Client is archived."));
  await act(() => renderCopySurface("detail"));
  const button = findButton("Duplicate invoice");
  expect(button).toBeDefined();
  await act(() => button?.click());
  expect(toast.error).toHaveBeenCalledWith("Client is archived.");
  expect(toast.success).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
  expect(button?.disabled).toBe(false);
  copyRequest.mockResolvedValue({ id: copyId });
  await act(() => button?.click());
  expect(push).toHaveBeenCalledOnce();
});

it("keeps duplicate locked after success while the source remains mounted", async () => {
  copyRequest.mockResolvedValue({ id: copyId });
  await act(() => renderCopySurface("detail"));
  const button = findButton("Duplicate invoice")!;
  await act(() => button.click());
  expect(push).toHaveBeenCalledExactlyOnceWith(`/invoices/${copyId}/edit`);

  await act(() => button.click());
  expect(button.disabled).toBe(true);
  expect(copyRequest).toHaveBeenCalledTimes(1);
});

it("shows historical fractional line amounts consistently with the saved total", async () => {
  await act(() =>
    render(
      <InvoiceDetailPageClient
        invoiceId={sent.id}
        invoice={{
          ...sent,
          amountCents: 56,
          lineItems: [
            {
              id: draft.id,
              description: "Consulting",
              quantity: "1.13",
              unitPriceCents: 50,
            },
          ],
          notes: null,
        }}
        canManage
      />,
    ),
  );
  expect(container.querySelector("tbody tr td:last-child")?.textContent).toBe(
    "$0.57",
  );
  expect(
    container.querySelector("tfoot tr:last-child td:last-child")?.textContent,
  ).toBe("$0.56");
  expect(container.querySelector("tfoot")?.textContent).toContain("-$0.01");
});

it.each(["list", "detail"] as const)(
  "hides duplication from members on the %s surface",
  async (surface) => {
    await act(() => renderCopySurface(surface, false));
    expect(findButton("Duplicate invoice")).toBeUndefined();
    expect(
      container.querySelector('[aria-label="Open actions for INV-17"]'),
    ).toBeNull();
  },
);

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

it("shows the display number and original currency in both invoice layouts", async () => {
  await act(() =>
    render(
      <InvoiceCollection
        userRole="owner"
        invoices={[{ ...ready, currency: "EUR", amountCents: 240000 }]}
      />,
    ),
  );

  const row = container.querySelector("tbody tr");
  expect(row?.textContent).toContain("#17");
  expect(row?.textContent).toContain("EUR\u00a02,400.00");
  expect(
    row?.querySelector('[data-slot="badge"][aria-label="Invoice status Sent"]')
      ?.textContent,
  ).toBe("Sent");
  expect(
    container.querySelectorAll('[aria-label="Invoice status Sent"]'),
  ).toHaveLength(3);
});

it("keeps a failed invoice query distinct from an empty workspace", async () => {
  await act(() =>
    render(<InvoiceCollection userRole="owner" invoices={null} />),
  );

  expect(container.querySelector('[role="alert"]')?.textContent).toBe(
    "Failed to load invoices.",
  );
  expect(container.textContent).not.toContain("No invoices yet");
  await act(() => findButton("Try again")?.click());
  expect(refresh).toHaveBeenCalledOnce();
});

it("shows the same rounded cents per line and in the preview totals", async () => {
  await act(() =>
    render(
      <InvoicePreview
        data={{
          currency: "USD",
          items: [
            { description: "Design", quantity: 0.5, unitPriceCents: 101 },
            { description: "Review", quantity: 0.5, unitPriceCents: 101 },
          ],
        }}
        clients={[]}
      />,
    ),
  );

  const lineAmounts = [...container.querySelectorAll("tbody tr td:last-child")];
  expect(lineAmounts.map((amount) => amount.textContent)).toEqual([
    "$0.51",
    "$0.51",
  ]);
  expect(
    container.querySelector("dl:last-child dd:last-child")?.textContent,
  ).toBe("$1.02");
});

async function selectPage() {
  vi.stubGlobal("PointerEvent", MouseEvent);
  await act(() =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Select all invoices"]')!
      .click(),
  );
}
const other = { ...draft, id: copyId, number: 18 };
it("requires confirmation before deleting an issued invoice from its menu", async () => {
  const { deleteInvoices } = await import("../server/actions");
  await act(() =>
    render(<InvoiceCollection userRole="owner" invoices={[sent]} />),
  );
  await act(() =>
    container
      .querySelector('[aria-label="Open actions for INV-17"]')!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      ),
  );
  await act(() =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((e) => e.textContent === "Delete")!
      .click(),
  );
  expect(deleteInvoices).not.toHaveBeenCalled();
  const dialog = document.querySelector('[role="alertdialog"]');
  expect(dialog?.textContent).toContain("INV-17");
  expect(dialog?.textContent).toMatch(/issued/i);
  await act(() => dialog!.querySelector("button")!.click());
  expect(deleteInvoices).not.toHaveBeenCalled();
});
it("guards repeated bulk confirmation and keeps conflicts visible", async () => {
  const { deleteInvoices } = await import("../server/actions");
  vi.mocked(deleteInvoices)
    .mockReset()
    .mockResolvedValue({ error: "Paid invoices cannot be deleted." });
  await act(() =>
    render(
      <InvoiceCollection
        userRole="owner"
        invoices={[sent, { ...other, status: "paid" }]}
      />,
    ),
  );
  await selectPage();
  await act(() => findButton("Delete")!.click());
  expect(deleteInvoices).not.toHaveBeenCalled();
  const dialog = document.querySelector('[role="alertdialog"]')!;
  expect(dialog.textContent).toContain("INV-18");
  const confirm = dialog.querySelectorAll("button")[1]!;
  await act(() => {
    confirm.click();
    confirm.click();
  });
  expect(deleteInvoices).toHaveBeenCalledExactlyOnceWith([draft.id, other.id]);
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
    "Paid invoices",
  );
});
it("offers download on mobile only for ready rows and shows pending and retry states", async () => {
  await act(() =>
    render(
      <InvoiceCollection
        userRole="owner"
        invoices={[sent, { ...other, status: "paid", pdfStatus: "failed" }]}
      />,
    ),
  );
  expect(container.querySelector('a[href$="/pdf"]')).toBeNull();
  expect(container.textContent).toContain("Preparing PDF");
  expect(findButton("Retry PDF")).toBeDefined();
  await act(() =>
    render(<InvoiceCollection userRole="owner" invoices={[ready]} />),
  );
  expect(container.querySelectorAll('a[href$="/pdf"]')).toHaveLength(1);
});
it("retains only failed IDs after partial bulk success", async () => {
  const { bulkUpdateInvoiceStatus } = await import("../server/actions");
  vi.mocked(bulkUpdateInvoiceStatus).mockResolvedValue({
    updatedIds: [other.id],
    failed: [{ id: draft.id, number: 17, reason: "Already sent" }],
    error: undefined,
  });
  await act(() =>
    render(<InvoiceCollection userRole="owner" invoices={[sent, other]} />),
  );
  await selectPage();
  await act(() =>
    [...container.querySelectorAll("button")]
      .find(
        (button) =>
          button.textContent?.includes("Mark as sent") &&
          button.closest(".fixed"),
      )!
      .click(),
  );
  expect(
    container
      .querySelector('[aria-label="Select invoice INV-18"]')
      ?.getAttribute("aria-checked"),
  ).toBe("false");
  expect(
    container
      .querySelector('[aria-label="Select invoice INV-17"]')
      ?.getAttribute("aria-checked"),
  ).toBe("true");
  expect(container.textContent).toContain("Already sent");
});
