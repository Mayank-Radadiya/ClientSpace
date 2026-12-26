// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { RecentActivityFeed } from "./RecentActivityFeed";
import { NotificationList } from "@/features/notifications/components/NotificationList";

const { retry } = vi.hoisted(() => ({ retry: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/trpc/client", () => {
  const useQuery = () => ({
    isError: true,
    isLoading: false,
    isFetching: false,
    refetch: retry,
  });
  return {
    trpc: {
      useUtils: () => ({}),
      activity: {
        getActivityLogs: { useQuery },
        getNotifications: { useQuery },
        markRead: { useMutation: () => ({}) },
        markAllRead: { useMutation: () => ({}) },
      },
    },
  };
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ["Recent activity", RecentActivityFeed, "Couldn’t load recent activity."],
  ["Notifications", NotificationList, "Couldn’t load notifications."],
] as const)(
  "%s gives users a retry when the query fails",
  async (_name, Component, message) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () => root.render(<Component />));
      const error = container.querySelector('[role="alert"]');
      expect(error?.textContent ?? "").toContain(message);
      const button = error?.querySelector("button");
      expect(button?.textContent).toBe("Try again");
      button?.click();
      expect(retry).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root.unmount());
    }
  },
);
