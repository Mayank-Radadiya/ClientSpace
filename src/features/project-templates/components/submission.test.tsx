// @vitest-environment jsdom

import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InstantiateTemplate } from "./InstantiateTemplate";
import { OnboardingChecklist } from "./OnboardingChecklist";
import { TemplateEditor } from "./TemplateEditor";

const view = {
  orgId: "00000000-0000-4000-8000-000000000001",
  userId: "00000000-0000-4000-8000-000000000002",
};
const template = {
  id: "00000000-0000-4000-8000-000000000003",
  name: "Website",
};
const client = { id: "00000000-0000-4000-8000-000000000004", name: "Client" };
const { complete } = vi.hoisted(() => ({ complete: vi.fn() }));

vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      projectTemplates: { myChecklist: { invalidate: vi.fn() } },
    }),
    projectTemplates: {
      listClients: {
        useInfiniteQuery: () => ({ data: { pages: [{ items: [client] }] } }),
      },
      myChecklist: {
        useInfiniteQuery: () => ({
          data: {
            pages: [
              {
                requiredTotal: 1,
                requiredCompleted: 0,
                items: [
                  {
                    id: "step",
                    projectId: "project",
                    projectName: "Website",
                    title: "Share assets",
                    status: "pending",
                    required: true,
                    sortOrder: 0,
                  },
                ],
              },
            ],
          },
        }),
      },
      completeChecklistItem: {
        useMutation: () => ({
          isPending: false,
          mutate: complete,
          mutateAsync: complete,
        }),
      },
    },
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  complete.mockReset();
});

async function render(element: ReactNode) {
  await act(() => root.render(element));
}

function submit() {
  container
    .querySelector("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

function deferredMutation() {
  const request = Promise.withResolvers<void>();
  return { request, dispatch: vi.fn(() => request.promise) };
}

it("dispatches template save once before pending state renders and unlocks after rejection", async () => {
  const { request, dispatch } = deferredMutation();
  await render(
    <TemplateEditor
      initial={{
        name: "Website",
        milestonesJson: [],
        foldersJson: [],
        checklistJson: [],
      }}
      saving={false}
      onSave={dispatch}
      onCancel={() => {}}
    />,
  );
  await act(() => {
    submit();
    submit();
  });
  expect(dispatch).toHaveBeenCalledOnce();
  dispatch.mockResolvedValueOnce(undefined);
  await act(() => request.reject(new Error("Retry the save")));
  await act(submit);
  expect(dispatch).toHaveBeenCalledTimes(2);
});

it("instantiates a project once before pending state renders and unlocks after success", async () => {
  const { request, dispatch } = deferredMutation();
  await render(
    <InstantiateTemplate
      template={template}
      view={view}
      saving={false}
      onCreate={dispatch}
      onCancel={() => {}}
    />,
  );
  const select = container.querySelector("select")!;
  const deadline =
    container.querySelector<HTMLInputElement>('input[type="date"]')!;
  await act(() => {
    select.value = client.id;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(deadline, "2030-01-01");
    deadline.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => {
    submit();
    submit();
  });
  expect(dispatch).toHaveBeenCalledOnce();
  await act(() => request.resolve());
  await act(submit);
  expect(dispatch).toHaveBeenCalledTimes(2);
});

it("dispatches a pending checklist step once before pending state renders and unlocks after rejection", async () => {
  const request = Promise.withResolvers<void>();
  complete.mockReturnValue(request.promise);
  await render(<OnboardingChecklist view={view} />);
  const button = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Mark complete: Share assets"]',
  )!;
  await act(() => {
    button.click();
    button.click();
  });
  expect(complete).toHaveBeenCalledExactlyOnceWith({ id: "step" });
  complete.mockResolvedValueOnce(undefined);
  await act(() => request.reject(new Error("Retry completion")));
  await act(() => button.click());
  expect(complete).toHaveBeenCalledTimes(2);
});
