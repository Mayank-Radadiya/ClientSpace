// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Navbar } from "./Navbar";

vi.mock("@/components/global/ThemeToggleButton", () => ({
  ThemeToggleButton: () => null,
}));

const destinations = ["features", "how-it-works", "pricing", "faq"];

it("hands focus to every mobile anchor heading and restores the trigger on Escape", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const frame = vi.fn();
  vi.stubGlobal("requestAnimationFrame", frame);
  try {
    await act(() =>
      root.render(
        <>
          <Navbar />
          {destinations.map((id) => (
            <section key={id} id={id}>
              <h2>{id}</h2>
            </section>
          ))}
        </>,
      ),
    );
    const trigger = host.querySelector<HTMLButtonElement>(
      '[aria-controls="marketing-navigation"]',
    )!;
    const menu = host.querySelector("#marketing-navigation")!;
    for (const destination of destinations) {
      await act(() => trigger.click());
      const link = menu.querySelector<HTMLAnchorElement>(
        `[href="#${destination}"]`,
      )!;
      const heading = host.querySelector(`#${destination} h2`);
      link.focus();
      const activation = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      await act(() => {
        link.dispatchEvent(activation);
      });
      expect(activation.defaultPrevented).toBe(false);
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      for (const [callback] of frame.mock.calls) callback(0);
      frame.mockClear();
      expect(document.activeElement).toBe(heading);
    }

    await act(() => trigger.click());
    const link = menu.querySelector<HTMLAnchorElement>("a")!;
    link.focus();
    await act(() => {
      link.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
