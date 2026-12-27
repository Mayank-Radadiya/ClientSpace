// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContractDetailClient } from "./ContractDetailClient";

const mocks = vi.hoisted(() => ({
  status: "draft",
  updateContract: vi.fn(),
  sendContract: vi.fn(),
  registerUpdate: vi.fn(),
  setEditable: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@tiptap/react", () => ({
  EditorContent: () => null,
  useEditorState: () => null,
  useEditor: ({ onUpdate }: { onUpdate: unknown }) => {
    mocks.registerUpdate(onUpdate);
    return { isActive: () => false, setEditable: mocks.setEditable };
  },
}));
vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({}),
    contracts: {
      getById: {
        useQuery: () => ({
          data: {
            title: "Terms",
            bodyHtml: "<p>Original draft</p>",
            status: mocks.status,
          },
        }),
      },
      update: { useMutation: () => ({ mutateAsync: mocks.updateContract }) },
      sendToClient: {
        useMutation: () => ({
          mutateAsync: mocks.sendContract,
          reset: () => undefined,
        }),
      },
      voidContract: { useMutation: () => ({}) },
    },
  },
}));

let container: HTMLDivElement;
let root: Root;

function edit(html: string) {
  const callback = mocks.registerUpdate.mock.lastCall?.[0];
  callback({ editor: { getHTML: () => html } });
}

function clickSend() {
  const sendButton =
    container.querySelector<HTMLButtonElement>("#send-contract-btn");
  expect(sendButton).toBeTruthy();
  sendButton?.click();
}

beforeEach(async () => {
  vi.resetAllMocks();
  mocks.status = "draft";
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(() =>
    root.render(<ContractDetailClient contractId="contract-draft" />),
  );
});

it.each([
  ["draft", "Draft"],
  ["sent", "Sent"],
  ["viewed", "Viewed"],
  ["signed", "Signed"],
  ["declined", "Declined"],
  ["expired", "Expired"],
])("shows the contract lifecycle at %s", async (status, label) => {
  mocks.status = status;
  await act(() =>
    root.render(<ContractDetailClient contractId="contract-draft" />),
  );
  expect(
    container.querySelector(
      '[aria-label="Contract lifecycle"] [aria-current="step"]',
    )?.textContent,
  ).toContain(label);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("waits for an in-flight autosave, then saves the latest edit before freezing the draft", async () => {
  let finishAutosave = () => {};
  let finishLatestSave = () => {};
  mocks.updateContract
    .mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishAutosave = resolve;
      }),
    )
    .mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishLatestSave = resolve;
      }),
    );

  await act(() => edit("<p>First edit</p>"));
  await act(() => vi.advanceTimersByTime(1500));
  await act(() => edit("<p>Latest edit</p>"));
  await act(clickSend);

  expect(mocks.setEditable).toHaveBeenCalledWith(false, false);
  expect(mocks.updateContract).toHaveBeenCalledTimes(1);
  expect(mocks.sendContract).not.toHaveBeenCalled();

  await act(finishAutosave);
  expect(mocks.updateContract).toHaveBeenNthCalledWith(2, {
    contractId: "contract-draft",
    bodyHtml: "<p>Latest edit</p>",
  });
  expect(mocks.sendContract).not.toHaveBeenCalled();

  await act(finishLatestSave);
  expect(mocks.sendContract).toHaveBeenCalledExactlyOnceWith({
    contractId: "contract-draft",
  });
});

it("aborts signing delivery when saving the pending draft fails", async () => {
  mocks.updateContract.mockRejectedValueOnce(new Error("write failed"));
  await act(() => edit("<p>Unsaved changes</p>"));
  await act(clickSend);

  expect(mocks.sendContract).not.toHaveBeenCalled();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Couldn’t save the latest edits",
  );

  mocks.updateContract.mockResolvedValueOnce(undefined);
  await act(clickSend);
  expect(mocks.updateContract).toHaveBeenLastCalledWith({
    contractId: "contract-draft",
    bodyHtml: "<p>Unsaved changes</p>",
  });
  expect(mocks.sendContract).toHaveBeenCalledOnce();
});
