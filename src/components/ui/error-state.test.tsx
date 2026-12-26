// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ErrorState } from "./error-state";

afterEach(() => vi.unstubAllGlobals());

it("announces recovery guidance and retries when the user presses Retry", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onRetry = vi.fn();
  const container = document.createElement("div");
  const root = createRoot(container);

  try {
    await act(async () => {
      root.render(
        <ErrorState
          title="Couldn’t load invoices"
          description="Check your connection and retry."
          onRetry={onRetry}
        />,
      );
    });

    expect(
      container.querySelector('[role="alert"]')?.textContent ?? "",
    ).toContain("Check your connection and retry.");
    expect(container.querySelector("h2")?.textContent).toBe(
      "Couldn’t load invoices",
    );
    const button = container.querySelector<HTMLButtonElement>(
      'button[type="button"]',
    );
    expect(button?.textContent).toBe("Retry");
    button?.click();
    expect(onRetry).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
  }
});
