// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { NewThreadDialog } from "./NewThreadDialog";

const { send, queries } = vi.hoisted(() => ({
  send: vi.fn(),
  queries: vi.fn(),
}));
vi.mock("@/lib/fonts", () => ({ geistSans: { className: "" } }));
vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    messages: {
      composeOptions: {
        useInfiniteQuery: (input: { search: string }) => {
          queries(input);
          return {
            data: { pages: [{ items: [], nextCursor: "more" }] },
            hasNextPage: true,
          };
        },
      },
      createThread: { useMutation: () => ({ mutate: send }) },
    },
  },
}));
vi.mock("@/components/ui/dialog", () => {
  const content = ({ children }: { children: ReactNode }) => <>{children}</>;
  return {
    Dialog: content,
    DialogContent: content,
    DialogDescription: content,
    DialogFooter: content,
    DialogHeader: content,
    DialogTitle: content,
  };
});

it("uses Enter in project search to find projects without submitting a valid draft", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const workspace = {
    orgId: "org-fixture",
    userId: "client-fixture",
    role: "client",
  };
  try {
    await act(() =>
      root.render(
        <NewThreadDialog
          portal
          workspace={workspace}
          onClose={() => {}}
          onCreate={() => {}}
          onRestoreFocus={() => null}
        />,
      ),
    );
    await act(() => {
      for (const [selector, value] of [
        ["#message-subject", "Approval"],
        ["#message-body", "Ready to approve."],
        ['[aria-label="Find projects"]', "Website"],
      ]) {
        const input = container.querySelector<
          HTMLInputElement | HTMLTextAreaElement
        >(selector!);
        expect(input).not.toBeNull();
        Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(input),
          "value",
        )?.set?.call(input, value);
        input!.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    const submit = container.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )!;
    expect(submit.disabled).toBe(false);

    const search = container.querySelector<HTMLInputElement>(
      '[aria-label="Find projects"]',
    )!;
    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await act(() => {
      search.dispatchEvent(enter);
    });
    expect(enter.defaultPrevented).toBe(true);
    expect(queries).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: "Website" }),
    );
    expect(send).not.toHaveBeenCalled();

    await act(() => submit.click());
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        subject: "Approval",
        body: "Ready to approve.",
      }),
    );
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
