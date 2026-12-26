// @vitest-environment jsdom
import React, { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { DigestEditor } from "./DigestEditor";
import { DigestGenerationForm } from "./DigestGenerationForm";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/trpc/client", () => {
  const mutation = { useMutation: () => ({ mutate: send, mutateAsync: send }) };
  return {
    trpc: {
      statusDigests: {
        edit: mutation,
        generate: mutation,
        publish: mutation,
        retryEmail: mutation,
        targets: {
          useQuery: () => ({ data: [{ id: "project", name: "Project" }] }),
        },
      },
    },
  };
});
vi.mock("@/components/ui/alert-dialog", () => {
  const content = ({ children }: { children: ReactNode }) => <>{children}</>;
  return Object.fromEntries(
    [
      "AlertDialog",
      "AlertDialogClose",
      "AlertDialogDescription",
      "AlertDialogFooter",
      "AlertDialogHeader",
      "AlertDialogPopup",
      "AlertDialogTitle",
      "AlertDialogTrigger",
    ].map((key) => [key, content]),
  );
});

const period = { periodStart: "2026-12-14", periodEnd: "2026-12-20" };
const scope = "workspace";

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it.each(["Generate", "Save", "Publish"])(
  "%s dispatches once per in-flight submission",
  async (action) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("React", React);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    let finish!: () => void;
    send.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    try {
      await act(() =>
        root.render(
          action === "Generate" ? (
            <DigestGenerationForm
              scope={scope}
              period={period}
              openDigest={() => {}}
            />
          ) : (
            <DigestEditor
              scope={scope}
              canPublish
              refresh={() => {}}
              digest={{
                ...period,
                id: "draft",
                projectName: "Project",
                status: "draft",
                summaryMarkdown: "Saved",
                changeOrders: [],
                revision: "2026-12-26T00:00:00.000Z",
                sentAt: null,
                reviewHash: "a".repeat(64),
                emailOutcome: null,
              }}
            />
          ),
        ),
      );
      if (action === "Generate") {
        await act(() => {
          const select = container.querySelector("select")!;
          select.value = "project";
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
      if (action === "Save") {
        await act(() => {
          const textarea = container.querySelector("textarea")!;
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value",
          )?.set?.call(textarea, "Edited");
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
        });
      }
      const submit = () => {
        if (action === "Publish") {
          [...container.querySelectorAll("button")]
            .find((button) => button.textContent === "Publish and send")!
            .click();
        } else {
          container
            .querySelector("form")!
            .dispatchEvent(
              new Event("submit", { bubbles: true, cancelable: true }),
            );
        }
      };
      await act(() => {
        submit();
        submit();
      });
      expect(send).toHaveBeenCalledOnce();
      if (action === "Publish")
        expect(send).toHaveBeenCalledWith({
          scope,
          id: "draft",
          reviewHash: "a".repeat(64),
        });
      await act(() => finish());
      await act(() => submit());
      expect(send).toHaveBeenCalledTimes(2);
      await act(() => finish());
    } finally {
      await act(() => root.unmount());
      container.remove();
    }
  },
);
