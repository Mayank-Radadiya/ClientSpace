// @vitest-environment jsdom
import React, { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { NotificationItem } from "./NotificationItem";

it("hydrates without a mismatch when the relative timestamp crosses a day", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const recover = vi.fn();
  const container = document.createElement("div");
  const row = (
    <NotificationItem
      id="notification"
      type="invoice.sent"
      title="Invoice sent"
      isRead={false}
      createdAt="2026-12-25T12:00:00Z"
      onClick={vi.fn()}
    />
  );

  try {
    vi.setSystemTime(new Date("2026-12-25T12:00:00Z"));
    container.innerHTML = renderToString(row);
    const serverTime = container.querySelector("time");
    expect(serverTime?.textContent).toContain("UTC");

    vi.setSystemTime(new Date("2026-12-26T12:01:00Z"));
    const root = hydrateRoot(container, row, { onRecoverableError: recover });
    try {
      await act(async () => {});
      expect(recover).not.toHaveBeenCalled();
      expect(container.querySelector("time")).toBe(serverTime);
      expect(serverTime?.textContent).toBe("1 day ago");
    } finally {
      await act(() => root.unmount());
    }
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
