// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES } from "../events";
import { NotificationPreferenceCentre } from "./NotificationPreferenceCentre";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({}),
    notifications: {
      patchPreferences: {
        useMutation: () => ({ mutate: save, mutateAsync: save }),
      },
      updateSlackWebhook: { useMutation: () => ({}) },
      testSlackWebhook: { useMutation: () => ({}) },
    },
  },
}));

const orgId = "951219d2-b6cf-4b84-a6ac-a79cb94b2c25";
let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  save.mockReset().mockResolvedValue({ success: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(() =>
    root.render(
      <NotificationPreferenceCentre
        workspaceOrgId={orgId}
        initialPreferences={DEFAULT_PREFERENCES}
        slackConnected={false}
        slackWorkspaceOrgId={null}
      />,
    ),
  );
});
afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const toggle = (channel: string) =>
  act(() =>
    container
      .querySelector<HTMLButtonElement>(`#pref-invoice\\.paid-${channel}`)!
      .click(),
  );
const debounce = () => act(async () => vi.advanceTimersByTimeAsync(800));

it("sends only edited fields and serializes a newer toggle behind the current save", async () => {
  let finish!: () => void;
  save.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await toggle("email");
  await debounce();
  expect(save).toHaveBeenCalledExactlyOnceWith({
    expectedOrgId: orgId,
    preferences: { "invoice.paid": { email: false } },
  });
  await toggle("slack");
  await debounce();
  expect(save).toHaveBeenCalledOnce();
  await act(async () => finish());
  expect(save).toHaveBeenLastCalledWith({
    expectedOrgId: orgId,
    preferences: { "invoice.paid": { slack: false } },
  });
});

it("keeps a failed patch visible and retries it on request", async () => {
  save.mockRejectedValueOnce(new Error("offline"));
  await toggle("email");
  await debounce();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Couldn’t save",
  );
  const retry = Array.from(container.querySelectorAll("button")).find(
    (button) => button.textContent === "Retry",
  );
  await act(() => retry?.click());
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[0]).toEqual(save.mock.calls[1]);
});

it("cancels debounced edits from the previous workspace", async () => {
  await toggle("email");
  await act(() =>
    root.render(
      <NotificationPreferenceCentre
        workspaceOrgId="new-workspace"
        initialPreferences={DEFAULT_PREFERENCES}
        slackConnected={false}
        slackWorkspaceOrgId={null}
      />,
    ),
  );
  await debounce();
  expect(save).not.toHaveBeenCalled();
});
