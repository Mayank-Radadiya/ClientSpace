// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TeamNotes } from "./TeamNotes";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  write: vi.fn(),
  refetch: vi.fn(),
  setData: vi.fn(),
}));

vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ projectNotes: { get: { setData: mocks.setData } } }),
    projectNotes: {
      get: { useQuery: mocks.query },
      upsert: { useMutation: () => ({ mutateAsync: mocks.write }) },
    },
  },
}));

let root: Root;
let host: HTMLDivElement;
const render = () => root.render(<TeamNotes projectId="project" />);
const editor = () => host.querySelector<HTMLElement>('[role="textbox"]');
const click = (name: string) =>
  [...host.querySelectorAll("button")]
    .find((button) => button.textContent?.includes(name))
    ?.click();

function edit(value: string) {
  const field = editor();
  if (field instanceof HTMLTextAreaElement) {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set?.call(field, value);
  } else if (field) {
    field.textContent = value;
  }
  field?.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(async () => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.query.mockReturnValue({
    isSuccess: true,
    data: { content: "Saved note" },
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(render);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("loads the confirmed note when opened after the query completes", async () => {
  await act(() => click("reveal"));
  const field = editor();
  expect(
    field instanceof HTMLTextAreaElement ? field.value : field?.textContent,
  ).toBe("Saved note");
});

it("keeps the editor unavailable until a successful read and offers retry", async () => {
  mocks.query.mockReturnValue({ isError: true, refetch: mocks.refetch });
  await act(() => click("reveal"));
  expect(editor()).toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeTruthy();
  await act(() => click("Retry"));
  expect(mocks.refetch).toHaveBeenCalledOnce();
});

it("warns about failure and retries the latest note", async () => {
  mocks.write
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({});
  await act(() => click("reveal"));
  await act(() => edit("Saved note\nNew line"));
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  ).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(host.textContent).toContain("Failed to save");
  await act(() => click("Retry save"));
  expect(mocks.write).toHaveBeenLastCalledWith({
    projectId: "project",
    content: "Saved note\nNew line",
  });
  expect(
    window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  ).toBe(true);
});

it("flushes a later edit in order even if the project panel unmounts", async () => {
  let finish = () => {};
  mocks.write
    .mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce({});
  await act(() => click("reveal"));
  await act(() => edit("First edit"));
  await act(() => vi.advanceTimersByTimeAsync(500));
  await act(() => edit("Latest edit"));
  await act(() => root.render(null));
  expect(mocks.write).toHaveBeenCalledOnce();
  await act(finish);
  expect(mocks.write).toHaveBeenNthCalledWith(2, {
    projectId: "project",
    content: "Latest edit",
  });
});
