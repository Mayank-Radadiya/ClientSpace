// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ContactResults, type Contact } from "./ContactResults";

const { success } = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success } }));

it.each(["grid", "list"] as const)(
  "allows copying long email addresses in %s view",
  async (view) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      "clipboard",
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    const email = `${"long-name-".repeat(12)}@example.com`;
    const companyName = "LongLinkedClientName".repeat(10);
    const contact = {
      id: "contact",
      name: "Casey",
      email,
      company: null,
      phone: null,
      category: "other",
      client: { companyName },
    } as Contact;
    try {
      await act(() =>
        root.render(
          <ContactResults
            contacts={[contact]}
            view={view}
            onEdit={() => {}}
            onDelete={() => {}}
          />,
        ),
      );
      const surface =
        view === "list" ? container.querySelector("table")! : container;
      const link =
        surface.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')!;
      expect(link.textContent).toBe(email);
      expect(link.querySelector(".truncate")).toBeNull();
      expect(
        Array.from(surface.querySelectorAll(".wrap-anywhere")).some(
          (node) => node.textContent === companyName,
        ),
      ).toBe(true);
      const copy = surface.querySelector<HTMLButtonElement>(
        'button[aria-label^="Copy email"]',
      );
      expect(copy).not.toBeNull();
      copy?.focus();
      expect(document.activeElement).toBe(copy);
      await act(() => copy?.click());
      expect(writeText).toHaveBeenCalledWith(email);
      expect(success).toHaveBeenCalledWith("Email copied.");
    } finally {
      await act(() => root.unmount());
      container.remove();
      if (originalClipboard)
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
      vi.unstubAllGlobals();
    }
  },
);
