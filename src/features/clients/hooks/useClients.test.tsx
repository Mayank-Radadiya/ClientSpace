// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ClientListItem } from "../client.types";
import { useClients } from "./useClients";

function client(
  id: string,
  outstandingByCurrency: ClientListItem["outstandingByCurrency"],
): ClientListItem {
  return {
    id,
    email: `${id}@example.com`,
    companyName: null,
    contactName: null,
    dbStatus: "active",
    displayStatus: "active",
    invitedAt: null,
    activeProjectCount: 0,
    outstandingByCurrency,
    revenueByCurrency: [],
    pendingInvite: false,
    lastActivityAt: null,
  };
}

it("filters by any positive balance and sorts by the chosen currency", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const rows = [
    client("first", [
      { currency: "USD", amountCents: 10_000 },
      { currency: "EUR", amountCents: -10_000 },
    ]),
    client("second", [{ currency: "EUR", amountCents: 5_000 }]),
    client("third", [{ currency: "USD", amountCents: 0 }]),
  ];
  const container = document.createElement("div");
  const root = createRoot(container);
  function Harness() {
    const { visibleClients, setSort, setSortCurrency, setStatFilter } =
      useClients({ clients: rows });
    return (
      <>
        <button onClick={() => setSort("outstanding_desc")}>Outstanding</button>
        <button onClick={() => setSortCurrency("USD")}>USD</button>
        <button onClick={() => setStatFilter("has_outstanding")}>
          Has outstanding
        </button>
        <ol>
          {visibleClients.map(({ id }) => (
            <li key={id}>{id}</li>
          ))}
        </ol>
      </>
    );
  }
  try {
    await act(() => root.render(<Harness />));
    const click = (name: string) =>
      act(() =>
        Array.from(container.querySelectorAll("button"))
          .find((button) => button.textContent === name)
          ?.click(),
      );
    const order = () =>
      Array.from(container.querySelectorAll("li"), (row) => row.textContent);
    await click("Has outstanding");
    await click("Outstanding");
    expect(order()).toEqual(["second", "first"]);
    await click("USD");
    expect(order()).toEqual(["first", "second"]);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
