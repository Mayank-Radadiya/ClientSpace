import type { UseFormReturn } from "react-hook-form";
import type { z } from "zod";
import type { updateProjectSchema, UpdateProjectInput } from "../../schemas";
import type { Project } from "../types";

type ProjectEditFields = Pick<
  Project,
  "name" | "description" | "status" | "priority" | "budget"
>;
export type ProjectEditFormValues = z.input<typeof updateProjectSchema>;
export type ProjectEditForm = UseFormReturn<
  ProjectEditFormValues,
  unknown,
  UpdateProjectInput
>;

export function projectEditDefaults(project: ProjectEditFields) {
  const { name, description, status, priority, budget } = project;
  return { name, description: description ?? "", status, priority, budget };
}

type SavedProject = ProjectEditFields & {
  id: string;
  updatedAt: Date | string;
};

export function resetProjectEditor(
  project: ProjectEditFields & Pick<Project, "id" | "updated_at">,
  saved: SavedProject | null,
  reset: (defaults: ProjectEditFields) => void,
  isEditing = false,
) {
  if (isEditing) return false;

  const waitingForRefresh =
    saved?.id === project.id &&
    new Date(saved.updatedAt).getTime() > Date.parse(project.updated_at);
  reset(projectEditDefaults(waitingForRefresh ? saved : project));
  return true;
}

export async function saveProjectEdits<T extends ProjectEditFields>(
  values: UpdateProjectInput,
  dirtyFields: ProjectEditForm["formState"]["dirtyFields"],
  save: (patch: UpdateProjectInput) => Promise<T>,
  reset: (defaults: ProjectEditFields) => void,
) {
  const fields = Object.keys(dirtyFields) as (keyof UpdateProjectInput)[];
  if (!fields.length) return;

  const patch = Object.fromEntries(
    fields.map((field) => [field, values[field]]),
  );
  const updated = await save(patch);
  reset(projectEditDefaults(updated));
  return updated;
}
