import { createFormControl } from "react-hook-form";
import { expect, it, vi } from "vitest";
import type { UpdateProjectInput } from "../../schemas";
import { projectEditDefaults, saveProjectEdits } from "./project-edit-form";

it("saves both renames when a project goes from A to B and back to A", async () => {
  const original = {
    name: "Project A",
    description: "Existing description",
    status: "in_progress",
    priority: "high",
    budget: null,
  } as const;
  const form = createFormControl<UpdateProjectInput>({
    defaultValues: projectEditDefaults(original),
  });
  let dirtyFields: Parameters<typeof saveProjectEdits>[1] = {};
  const unsubscribe = form.subscribe({
    formState: { dirtyFields: true },
    callback: (state) => {
      dirtyFields = state.dirtyFields ?? {};
    },
  });
  const save = vi.fn(async (patch: UpdateProjectInput) => ({
    ...original,
    name: patch.name ?? original.name,
  }));
  const submit = form.handleSubmit(async (values) => {
    await saveProjectEdits(values, dirtyFields, save, form.reset);
  });

  try {
    form.register("name");
    form.setValue("name", "Project B", { shouldDirty: true });
    await submit();
    expect(save).toHaveBeenNthCalledWith(1, { name: "Project B" });
    expect(form.getFieldState("name").isDirty).toBe(false);

    form.setValue("name", "Project A", { shouldDirty: true });
    expect(form.getFieldState("name").isDirty).toBe(true);
    await submit();
    expect(save).toHaveBeenNthCalledWith(2, { name: "Project A" });
    expect(form.getFieldState("name").isDirty).toBe(false);
    await submit();
    expect(save).toHaveBeenCalledTimes(2);
  } finally {
    unsubscribe();
  }
});
