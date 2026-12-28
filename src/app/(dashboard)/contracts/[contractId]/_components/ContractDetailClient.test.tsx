// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContractDetailClient } from "./ContractDetailClient";

const mocks = vi.hoisted(() => ({
  status: "draft",
  push: vi.fn(),
  updateContract: vi.fn(),
  sendContract: vi.fn(),
  registerUpdate: vi.fn(),
  setEditable: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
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
    root.render(
      <ContractDetailClient contractId="contract-draft" canManageContracts />,
    ),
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
    root.render(
      <ContractDetailClient contractId="contract-draft" canManageContracts />,
    ),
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

it("waits for a pending edit before following the Contracts link", async () => {
  let finish = () => {};
  mocks.updateContract.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  await act(() => edit("<p>Edited before leaving</p>"));
  const back = [...container.querySelectorAll("button, a")].find(
    (element) => element.textContent?.trim() === "Contracts",
  ) as HTMLElement;
  await act(() => back.click());
  expect(mocks.updateContract).toHaveBeenCalledOnce();
  expect(mocks.push).not.toHaveBeenCalled();
  await act(finish);
  expect(mocks.push).toHaveBeenCalledWith("/contracts");
});

it("warns during reload and lets the editor retry a failed save", async () => {
  mocks.updateContract.mockRejectedValueOnce(new Error("write failed"));
  await act(() => edit("<p>Still here</p>"));
  const unload = () =>
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  expect(unload()).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(1500));
  expect(container.textContent).toContain("Save failed");

  const retry = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Retry save",
  );
  expect(retry).toBeDefined();
  mocks.updateContract.mockResolvedValueOnce(undefined);
  await act(() => retry?.click());
  expect(unload()).toBe(true);
  expect(mocks.updateContract).toHaveBeenLastCalledWith({
    contractId: "contract-draft",
    bodyHtml: "<p>Still here</p>",
  });
});

it.each(["draft", "sent"])(
  "shows %s contracts to members without mutation controls",
  async (status) => {
    mocks.status = status;
    const props = { contractId: "contract-draft", canManageContracts: false };
    await act(() => root.render(<ContractDetailClient {...props} />));
    expect(container.textContent).toContain("Original draft");
    expect(container.querySelector("#send-contract-btn")).toBeNull();
    expect(container.textContent).not.toContain("Void contract");
  },
);

it("waits for a failed sidebar save and stays when discard is cancelled", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const link = document.createElement("a");
  link.href = "/projects";
  const navigate = vi.fn((event: MouseEvent) => event.preventDefault());
  link.addEventListener("click", navigate);
  document.body.append(link);
  try {
    mocks.updateContract.mockRejectedValueOnce(new Error("offline"));
    await act(() => edit("<p>Changed in draft</p>"));
    await act(() => link.click());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("discard"));
    expect(navigate).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Save failed");

    mocks.updateContract.mockResolvedValueOnce(undefined);
    await act(() => link.click());
    expect(navigate).toHaveBeenCalledOnce();
  } finally {
    link.remove();
    confirm.mockRestore();
  }
});
