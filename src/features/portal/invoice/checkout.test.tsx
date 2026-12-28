// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PaymentForm } from "./PaymentForm";
import { PaymentPanel } from "./PaymentPanel";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  refresh: vi.fn(),
  query: vi.fn(),
}));
vi.mock("next/navigation", () => {
  const router = { refresh: mocks.refresh };
  return { useRouter: () => router };
});
vi.mock("@stripe/stripe-js", () => ({
  loadStripe: () => Promise.resolve(null),
}));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: ReactNode }) => children,
  PaymentElement: () => <div />,
  useStripe: () => ({ confirmPayment: mocks.confirm }),
  useElements: () => ({}),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
vi.mock("@/trpc/client", () => {
  const client = { portal: { paymentStatus: { query: mocks.query } } };
  return {
    trpc: {
      useUtils: () => ({ client }),
      portal: { createPaymentIntent: { useMutation: () => ({}) } },
    },
  };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.confirm.mockReset();
  mocks.query.mockReset();
  mocks.refresh.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("releases submission after Stripe rejects and uses the portal's origin on retry", async () => {
  const onSettling = vi.fn();
  mocks.confirm
    .mockRejectedValueOnce(new Error("SDK rejection"))
    .mockResolvedValueOnce({
      paymentIntent: { status: "processing" },
    });
  await act(() =>
    root.render(
      <PaymentForm
        clientSecret="fixture"
        publishableKey="fixture"
        invoiceId="invoice"
        amount={1000}
        currency="USD"
        onSettling={onSettling}
      />,
    ),
  );
  const submit = () =>
    container
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await act(async () => {
    submit();
  });
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Could not confirm",
  );
  expect(container.querySelector("button")?.disabled).toBe(false);
  await act(async () => {
    submit();
  });
  expect(mocks.confirm.mock.calls[1]?.[0].confirmParams.return_url).toBe(
    `${window.location.origin}/portal/invoices/invoice?payment=return`,
  );
  expect(onSettling).toHaveBeenCalledTimes(1);
});

it("bounds a stalled return check, allows retry, and confirms only on a paid invoice", async () => {
  mocks.query
    .mockReturnValueOnce(new Promise(() => undefined))
    .mockResolvedValueOnce("settling")
    .mockResolvedValueOnce("paid");
  await act(() =>
    root.render(<PaymentPanel invoiceId="invoice" returnedFromPayment />),
  );
  expect(container.textContent).toContain("Checking payment status");
  expect(container.textContent).not.toContain("Pay invoice");

  await act(() => vi.advanceTimersByTimeAsync(25000));
  expect(container.textContent).toContain(
    "Payment confirmation is still pending",
  );
  await act(async () => {
    container.querySelector("button")!.click();
  });
  expect(mocks.refresh).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(container.textContent).toContain("Payment confirmed");
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});
