// @vitest-environment jsdom

import { act, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MessagesInbox } from "./MessagesInbox";

const first = "10000000-0000-4000-8000-000000000001";
const second = "10000000-0000-4000-8000-000000000002";
const restricted = "10000000-0000-4000-8000-000000000003";
const workspace = { orgId: first, userId: second, role: "owner" };
const { errorToast, getThread } = vi.hoisted(() => ({
  errorToast: vi.fn(),
  getThread: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (listener) => {
          window.addEventListener("popstate", listener);
          return () => window.removeEventListener("popstate", listener);
        },
        () => window.location.search,
      ),
    ),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({}) }));
vi.mock("sonner", () => ({ toast: { error: errorToast } }));
vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ messages: { listThreads: { invalidate: vi.fn() } } }),
    messages: {
      listThreads: {
        useInfiniteQuery: () => ({ data: { pages: [{ items: [] }] } }),
      },
      getThread: { useInfiniteQuery: getThread },
      markThreadRead: { useMutation: () => ({ mutate: vi.fn() }) },
      sendMessage: { useMutation: () => ({}) },
    },
  },
}));
vi.mock("./ThreadList", () => ({
  ThreadList: ({ onSelect }: { onSelect: (id: string) => void }) => (
    <button onClick={() => onSelect(second)}>Select second thread</button>
  ),
}));

async function setup(
  run: (container: HTMLDivElement) => Promise<void>,
  portal = false,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  getThread.mockImplementation(({ threadId }: { threadId: string }) =>
    threadId === restricted
      ? { isError: true, error: { data: { code: "NOT_FOUND" } } }
      : {
          data: {
            pages: [
              {
                thread: {
                  subject:
                    threadId === first ? "First thread" : "Second thread",
                },
                items: [],
              },
            ],
          },
        },
  );
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  function notify(change: typeof push) {
    return (data: unknown, unused: string, url?: string | URL | null) => {
      change(data, unused, url);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
  }
  const pushSpy = vi
    .spyOn(history, "pushState")
    .mockImplementation(notify(push));
  const replaceSpy = vi
    .spyOn(history, "replaceState")
    .mockImplementation(notify(replace));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const initialThread =
    new URLSearchParams(location.search).get("thread") ?? undefined;
  try {
    await act(() =>
      root.render(
        <MessagesInbox
          portal={portal}
          initialThread={initialThread}
          workspace={workspace}
        />,
      ),
    );
    await run(container);
  } finally {
    await act(() => root.unmount());
    container.remove();
    pushSpy.mockRestore();
    replaceSpy.mockRestore();
    replace(null, "", "/");
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
}

function historyStep(move: () => void) {
  return new Promise<void>((resolve) => {
    window.addEventListener("popstate", () => resolve(), { once: true });
    move();
  });
}

const focusFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

it("synchronizes selection, Back, Forward and close with the URL and focus", async () => {
  history.replaceState(null, "", `/messages?thread=${first}&view=all#inbox`);
  await setup(async (container) => {
    expect(container.querySelector("h2")?.textContent).toBe("First thread");
    await act(() =>
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Select second thread")
        ?.click(),
    );
    await focusFrame();
    expect(location.search).toBe(`?thread=${second}&view=all`);
    expect(document.activeElement?.textContent).toBe("Second thread");
    await act(() => historyStep(() => history.back()));
    expect(container.querySelector("h2")?.textContent).toBe("First thread");
    await act(() => historyStep(() => history.forward()));
    expect(container.querySelector("h2")?.textContent).toBe("Second thread");
    await act(() =>
      container
        .querySelector<HTMLButtonElement>(
          '[aria-label="Back to conversations"]',
        )
        ?.click(),
    );
    await focusFrame();
    expect(location.search + location.hash).toBe("?view=all#inbox");
    expect(document.activeElement?.id).toBe("message-search");
  });
});

it.each(["malformed", restricted])(
  "clears an unavailable thread URL (%s) and gives feedback",
  async (id) => {
    history.replaceState(null, "", `/messages?thread=${id}&view=all`);
    await setup(async (container) => {
      expect(container.querySelector("h2")).toBeNull();
      expect(location.search).toBe("?view=all");
      expect(errorToast).toHaveBeenCalledOnce();
      if (id === "malformed") expect(getThread).not.toHaveBeenCalled();
    });
  },
);

it("keeps the existing portal props compatible with thread deep links", async () => {
  history.replaceState(null, "", `/portal/messages?thread=${first}`);
  await setup(async (container) => {
    expect(container.querySelector("h2")?.textContent).toBe("First thread");
    await focusFrame();
    expect(document.activeElement?.textContent).toBe("First thread");
  }, true);
});
