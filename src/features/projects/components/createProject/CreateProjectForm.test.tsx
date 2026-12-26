// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CreateProjectForm } from "./CreateProjectForm";

type MutationError = { message: string; data: { code: "FORBIDDEN" } };
const { useMutation } = vi.hoisted(() => ({
  useMutation: vi.fn<
    (options: { onError: (error: MutationError) => void }) => object
  >(() => ({})),
}));

vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({}),
    project: { create: { useMutation } },
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

it.each([
  [
    "This workspace has reached its project limit.",
    "This workspace has reached its project limit.",
  ],
  [
    "An arbitrary permission error",
    "You do not have permission to create projects.",
  ],
])("renders the correct form error for %s", async (message, expected) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(() => root.render(<CreateProjectForm clients={[]} />));
    const [{ onError }] = useMutation.mock.lastCall!;
    await act(() => onError({ message, data: { code: "FORBIDDEN" } }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      expected,
    );
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
