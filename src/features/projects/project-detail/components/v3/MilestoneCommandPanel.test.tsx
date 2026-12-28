// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MilestoneCommandPanel } from "./MilestoneCommandPanel";

it("uses a single native radio group and saves the selected lane", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  try {
    await act(() =>
      root.render(
        <MilestoneCommandPanel
          milestone={{
            id: "milestone",
            org_id: "workspace",
            project_id: "project",
            title: "Design review",
            status: "todo",
            completed: false,
            order: 0,
            due_date: null,
            completed_at: null,
          }}
          isSaving={false}
          onClose={() => {}}
          onUpdate={onUpdate}
        />,
      ),
    );
    const radios = [
      ...host.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    ];
    expect(radios).toHaveLength(3);
    expect(radios[0]?.name).toBeTruthy();
    expect(new Set(radios.map(({ name }) => name)).size).toBe(1);
    expect(
      radios.filter(({ checked }) => checked).map(({ value }) => value),
    ).toEqual(["todo"]);
    await act(() => radios[1]?.click());
    await act(() =>
      [...host.querySelectorAll("button")]
        .find((button) => button.textContent?.trim() === "Save changes")
        ?.click(),
    );
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "in_progress" }),
    );
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
