// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AgencyDigests } from "./AgencyDigests";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  edit: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      statusDigests: { listTeam: { invalidate: mocks.invalidate } },
    }),
    statusDigests: {
      listTeam: { useQuery: mocks.list },
      edit: { useMutation: () => ({ mutateAsync: mocks.edit }) },
      publish: { useMutation: () => ({}) },
      retryEmail: { useMutation: () => ({}) },
    },
  },
}));
vi.mock("./DigestGenerationForm", () => ({ DigestGenerationForm: () => null }));

it("keeps typing in both digest fields through a delayed save and a revision change", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const period = { periodStart: "2026-01-05", periodEnd: "2026-01-11" };
  const render = () =>
    root.render(<AgencyDigests scope="workspace" period={period} canPublish />);
  let digest = {
    ...period,
    id: "digest",
    projectId: "project",
    projectName: "Website",
    status: "draft",
    revision: "2026-01-10T00:00:00.000Z",
    summaryMarkdown: "Original summary",
    changeOrders: ["Original change order"],
  };
  mocks.list.mockImplementation(() => ({
    isSuccess: true,
    data: { items: [digest] },
  }));
  let acknowledge: (revision: string) => void = () => {};
  mocks.edit.mockImplementationOnce(
    () =>
      new Promise<{ revision: string }>((resolve) => {
        acknowledge = (revision) => resolve({ revision });
      }),
  );
  function enter(index: number, value: string) {
    const field = host.querySelectorAll("textarea")[index]!;
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const save = () =>
    host
      .querySelector<HTMLButtonElement>('button[form="digest-copy"]')
      ?.click();
  try {
    await act(render);
    await act(() =>
      [...host.querySelectorAll("button")]
        .find((button) => button.textContent?.includes("Website"))
        ?.click(),
    );
    await act(() => {
      enter(0, "Saved summary");
      enter(1, "Saved change order");
    });
    await act(save);
    expect(mocks.edit).toHaveBeenCalledWith(
      expect.objectContaining({
        summaryMarkdown: "Saved summary",
        changeOrders: ["Saved change order"],
      }),
    );
    await act(() => {
      enter(0, "Newer summary");
      enter(1, "Newer change order");
    });
    digest = {
      ...digest,
      revision: "2026-01-10T00:01:00.000Z",
      summaryMarkdown: "Saved summary",
      changeOrders: ["Saved change order"],
    };
    await act(() => acknowledge(digest.revision));
    await act(render);
    expect(
      [...host.querySelectorAll("textarea")].map((field) => field.value),
    ).toEqual(["Newer summary", "Newer change order"]);
    mocks.edit.mockResolvedValueOnce({ revision: "2026-01-10T00:02:00.000Z" });
    await act(save);
    expect(mocks.edit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        revision: digest.revision,
        summaryMarkdown: "Newer summary",
        changeOrders: ["Newer change order"],
      }),
    );
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
