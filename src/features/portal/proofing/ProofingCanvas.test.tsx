// @vitest-environment jsdom

import { act } from "react";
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

vi.mock("react-pdf", () => ({
  Document: () => null,
  Page: () => null,
  pdfjs: { GlobalWorkerOptions: {} },
}));

vi.mock("@/lib/trpc/client", () => {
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
