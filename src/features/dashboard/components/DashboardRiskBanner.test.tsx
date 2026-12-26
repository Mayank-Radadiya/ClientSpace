// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DashboardRiskBanner } from "./DashboardRiskBanner";

it("reads a dismissal from another tab on remount and keeps the mounted warning visible", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    removeItem: (key: string) => storage.delete(key),
  });
  const container = document.createElement("div");
  const root = createRoot(container);
  const banner = (
    <DashboardRiskBanner
      id="risk-1"
      projectId="project-1"
      riskScore="high"
      summary="Several tasks are overdue."
      projectName="Website"
      clientName="Test Client"
      overdueCount={2}
      unresolvedAnnotations={0}
      openChangeRequests={0}
      generatedAt={new Date()}
    />
  );
  const key = "dismissed_health_risk-1";
  const expiry = String(Date.now() + 24 * 60 * 60 * 1000);
  const findAlert = () => container.querySelector('[role="alert"]');

  try {
    await act(() => root.render(banner));
    expect(findAlert()).not.toBeNull();

    await act(() => {
      storage.set(key, expiry);
      window.dispatchEvent(
        new StorageEvent("storage", { key, newValue: expiry }),
      );
    });
    expect(findAlert()).not.toBeNull();

    await act(() => root.render(null));
    await act(() => root.render(banner));
    expect(findAlert()).toBeNull();
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
