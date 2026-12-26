import { createFormControl } from "react-hook-form";
import { expect, it, vi } from "vitest";
import type { UpdateProjectInput } from "../../schemas";
import {
  projectEditDefaults,
  resetProjectEditor,
  saveProjectEdits,
} from "./project-edit-form";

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

it("uses external edits on reopen and preserves a newer save while props refresh", async () => {
  const yesterday = "2026-12-24T00:00:00.000Z";
  const original = {
    id: "project",
    name: "Project A",
    description: "A description",
    status: "in_progress",
    priority: "high",
    budget: null,
    updated_at: yesterday,
  } as const;
  const external = {
    ...original,
    name: "Project B",
    updated_at: "2026-12-25T00:00:00.000Z",
  };
  const saved = {
    ...original,
    updatedAt: new Date("2026-12-26T00:00:00.000Z"),
  };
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
  const save = vi.fn(async () => saved);

  try {
    resetProjectEditor(external, null, form.reset);
    expect(form.getValues("name")).toBe("Project B");
    form.register("name");
    form.setValue("name", "Project A", { shouldDirty: true });
    await form.handleSubmit(async (values) => {
      await saveProjectEdits(values, dirtyFields, save, form.reset);
    })();
    expect(save).toHaveBeenCalledExactlyOnceWith({ name: "Project A" });
    resetProjectEditor(external, saved, form.reset);
    expect(form.getValues("name")).toBe("Project A");
    resetProjectEditor(
      {
        ...external,
        name: "Project C",
        updated_at: "2026-12-27T00:00:00.000Z",
      },
      saved,
      form.reset,
    );
    expect(form.getValues("name")).toBe("Project C");
  } finally {
    unsubscribe();
  }
});

it("preserves draft values and dirty fields when Edit is clicked again", () => {
  const project = {
    id: "project",
    name: "Saved project",
    description: "Saved description",
    status: "in_progress",
    priority: "high",
    budget: null,
    updated_at: "2026-12-26T00:00:00.000Z",
  } as const;
  const form = createFormControl<UpdateProjectInput>({
    defaultValues: projectEditDefaults(project),
  });
  const unsubscribe = form.subscribe({
    formState: { dirtyFields: true },
    callback: () => {},
  });

  try {
    let isEditing = false;
    const clickEdit = () => {
      const opened = resetProjectEditor(project, null, form.reset, isEditing);
      if (opened) isEditing = true;
      return opened;
    };

    expect(clickEdit()).toBe(true);
    form.register("name");
    form.register("description");
    form.setValue("name", "Draft project", { shouldDirty: true });
    form.setValue("description", "Draft description", { shouldDirty: true });

    expect(clickEdit()).toBe(false);

    expect(form.getValues()).toMatchObject({
      name: "Draft project",
      description: "Draft description",
    });
    expect(form.getFieldState("name").isDirty).toBe(true);
    expect(form.getFieldState("description").isDirty).toBe(true);
  } finally {
    unsubscribe();
  }
});
