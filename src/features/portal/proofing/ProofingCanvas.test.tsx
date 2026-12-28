// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThreadSidePanel } from "./AnnotationPopover";
import { ProofingCanvas } from "./ProofingCanvas";
import type { Annotation } from "./types";

const transport = vi.hoisted(() => ({
  listeners: new Map<string, (payload: unknown) => void>(),
  query: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    channel() {
      return {
        on(
          _type: string,
          { event }: { event: string },
          listener: (payload: unknown) => void,
        ) {
          transport.listeners.set(event, listener);
          return this;
        },
        subscribe() {
          return this;
        },
      };
    },
    removeChannel: () => Promise.resolve("ok"),
  }),
}));

vi.mock("react-pdf", async () => {
  const { useEffect } = await import("react");
  return {
    Document: ({
      children,
      onLoadSuccess,
    }: {
      children: ReactNode;
      onLoadSuccess: (document: { numPages: number }) => void;
    }) => {
      useEffect(() => {
        onLoadSuccess({ numPages: 20 });
      }, [onLoadSuccess]);
      return <div>{children}</div>;
    },
    Page: ({ pageNumber, width }: { pageNumber: number; width: number }) => (
      <canvas data-page={pageNumber} width={width} />
    ),
    pdfjs: { GlobalWorkerOptions: {} },
  };
});

vi.mock("@/trpc/client", () => {
  const client = {
    comments: { getAnnotationsForAsset: { query: transport.query } },
  };
  const mutation = { useMutation: () => ({}) };
  return {
    trpc: {
      useUtils: () => ({ client }),
      comments: {
        createAnnotation: mutation,
        createReply: mutation,
        resolveAnnotation: mutation,
      },
    },
  };
});

const assetId = "68443d82-f65c-41e8-a008-c48d9c545076";
const orgId = "7b2426c1-a6bd-482e-b09d-5f441c69bf7d";
const foreignId = "022cb5c0-f435-47ff-8da6-53dec7daa927";
const original: Annotation = {
  id: "original",
  body: "Original feedback",
  parentId: null,
  createdAt: "2026-12-26T12:00:00Z",
  resolved: false,
  metadata: { x: 10, y: 10, page: null, resolved: false, pinNumber: 1 },
  author: {
    id: "author",
    name: "Reviewer",
    email: "",
    avatarUrl: null,
    role: "client",
  },
  replies: [],
};

let container: HTMLElement;
let root: Root;

function broadcast(event: string, payload: unknown) {
  transport.listeners.get(event)?.({ type: "broadcast", event, payload });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  transport.listeners.clear();
  transport.query.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(() =>
    root.render(
      <ProofingCanvas
        orgId={orgId}
        assetId={assetId}
        assetType="image"
        assetUrl="/asset.png"
        initialAnnotations={[original]}
        canAddAnnotations
        currentUserId="reviewer"
        currentUserName="Reviewer"
        currentUserRole="client"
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

it("keeps the visible pin and discards forged content from legacy broadcasts", async () => {
  await act(() => {
    broadcast("annotation:created", {
      comment: { ...original, id: "forged", body: "Forged feedback" },
    });
    broadcast("annotation:resolved", { commentId: original.id });
  });

  expect(container.textContent).toContain("Original feedback");
  expect(container.textContent).not.toContain("Forged feedback");
});

it("coalesces same-scope hints and changes pins only after the authorized response", async () => {
  let respond: (snapshot: Annotation[]) => void = () => undefined;
  transport.query.mockReturnValue(
    new Promise<Annotation[]>((resolve) => {
      respond = resolve;
    }),
  );

  await act(() => {
    broadcast("annotation:changed", { assetId, orgId });
    broadcast("annotation:changed", { assetId, orgId });
  });

  expect(container.textContent).toContain("Original feedback");
  expect(transport.query).not.toHaveBeenCalled();

  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(transport.query).toHaveBeenCalledTimes(1);
  expect(transport.query.mock.calls[0]?.[0]).toEqual({ assetId });
  expect(container.textContent).toContain("Original feedback");

  await act(() => respond([{ ...original, body: "Authorized feedback" }]));
  expect(container.textContent).toContain("Authorized feedback");
  expect(container.textContent).not.toContain("Original feedback");
});

it("ignores foreign scope and extra content in hint payloads", async () => {
  await act(() => {
    broadcast("annotation:changed", { orgId, assetId: foreignId });
    broadcast("annotation:changed", { orgId: foreignId, assetId });
    broadcast("annotation:changed", { orgId, assetId, commentId: original.id });
    broadcast("annotation:changed", { orgId, assetId, comment: original });
  });

  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(transport.query).not.toHaveBeenCalled();
  expect(container.textContent).toContain("Original feedback");
});

it("renders the thread even if an older annotation or reply has an invalid timestamp", () => {
  const html = renderToStaticMarkup(
    <ThreadSidePanel
      annotation={{
        ...original,
        createdAt: "not-a-date",
        replies: [
          {
            ...original,
            id: "reply",
            body: "Earlier reply",
            createdAt: "not-a-date",
          },
        ],
      }}
      onClose={() => {}}
      onReply={async () => {}}
      onResolve={async () => {}}
      currentUserId="reviewer"
      currentUserRole="client"
      isAgency={false}
    />,
  );

  expect(html).toContain("Original feedback");
  expect(html).toContain("Earlier reply");
  expect(html).toContain("Time unavailable");
});

function dispatchTouch(
  target: HTMLElement,
  name: string,
  x: number,
  y: number,
) {
  const event = new Event(name, { bubbles: true });
  Object.defineProperty(event, "touches", {
    value: [{ clientX: x, clientY: y }],
  });
  target.dispatchEvent(event);
}

async function loadedImageOverlay() {
  const image = container.querySelector("img")!;
  await act(() => image.dispatchEvent(new Event("load")));
  const overlay = container.querySelector<HTMLButtonElement>(
    '[aria-label="Add feedback pin on asset"]',
  )!;
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue(
    new DOMRect(10, 20, 100, 200),
  );
  return overlay;
}

it("places a long-press pin using coordinates captured during dispatch", async () => {
  const overlay = await loadedImageOverlay();
  await act(() => dispatchTouch(overlay, "touchstart", 35, 170));
  await act(() => vi.advanceTimersByTimeAsync(500));
  const pendingPin = Array.from(
    container.querySelectorAll<HTMLElement>("div"),
  ).find((element) => element.textContent === "?" && element.style.left);
  expect(pendingPin?.style.left).toBe("25%");
  expect(pendingPin?.style.top).toBe("75%");
});

it.each(["touchmove", "touchcancel", "touchend"])(
  "cancels long press on %s",
  async (event) => {
    const overlay = await loadedImageOverlay();
    await act(() => {
      dispatchTouch(overlay, "touchstart", 35, 170);
      dispatchTouch(overlay, event, 65, 180);
    });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(container.textContent).not.toContain("?");
  },
);

it("fits a long PDF to the viewport and mounts only nearby canvases", async () => {
  let visibility: (
    entries: Array<{ target: Element; isIntersecting: boolean }>,
  ) => void = () => undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(
        private callback: (
          entries: Array<{ contentRect: { width: number } }>,
        ) => void,
      ) {}
      observe() {
        this.callback([{ contentRect: { width: 280 } }]);
      }
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof visibility) {
        visibility = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  await act(() =>
    root.render(
      <ProofingCanvas
        key="pdf"
        assetId={assetId}
        orgId={orgId}
        assetType="pdf"
        assetUrl="/proof.pdf"
        initialAnnotations={[]}
        canAddAnnotations
        currentUserId="reviewer"
        currentUserName="Reviewer"
        currentUserRole="client"
      />,
    ),
  );
  const pages = container.querySelectorAll("[data-proof-page]");
  expect(pages).toHaveLength(20);
  expect(container.querySelectorAll("canvas")).toHaveLength(1);
  expect(container.querySelector("canvas")?.width).toBe(280);

  await act(() =>
    visibility([
      { target: pages[7]!, isIntersecting: true },
      { target: pages[8]!, isIntersecting: true },
    ]),
  );
  expect(container.querySelector("canvas[data-page='8']")).not.toBeNull();
  expect(container.querySelectorAll("canvas")).toHaveLength(3);
});

it("keeps the complete resolved feedback thread readable on reopening", async () => {
  const annotation = {
    ...original,
    resolved: true,
    replies: [
      {
        ...original,
        id: "resolved-reply",
        body: "Reply on the resolved proof",
      },
    ],
  };
  await act(() =>
    root.render(
      <ProofingCanvas
        key="reopened"
        orgId={orgId}
        assetId={assetId}
        assetType="image"
        assetUrl="/asset.png"
        initialAnnotations={[annotation]}
        canAddAnnotations={false}
        currentUserId="reviewer"
        currentUserName="Reviewer"
        currentUserRole="client"
      />,
    ),
  );
  function click(label: string) {
    Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes(label))
      ?.click();
  }
  expect(container.textContent).toContain("0 Open");
  await act(() => click("Resolved (1)"));
  const scrollIntoView = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "scrollIntoView",
  );
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
  try {
    await act(() => click("Original feedback"));
    expect(container.textContent).toContain("Reply on the resolved proof");
    expect(
      container.querySelector('[placeholder="Reply to this thread..."]'),
    ).toBeNull();
  } finally {
    if (scrollIntoView)
      Object.defineProperty(
        HTMLElement.prototype,
        "scrollIntoView",
        scrollIntoView,
      );
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});
