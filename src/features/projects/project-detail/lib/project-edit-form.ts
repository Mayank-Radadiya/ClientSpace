import type { UseFormReturn } from "react-hook-form";
import type { UpdateProjectInput } from "../../schemas";
import type { Project } from "../types";

type ProjectEditFields = Pick<
  Project,
  "name" | "description" | "status" | "priority" | "budget"
>;
type ProjectEditForm = UseFormReturn<UpdateProjectInput>;

export function projectEditDefaults(project: ProjectEditFields) {
  const { name, description, status, priority, budget } = project;
  return { name, description: description ?? "", status, priority, budget };
}

export async function saveProjectEdits<T extends ProjectEditFields>(
  values: UpdateProjectInput,
  dirtyFields: ProjectEditForm["formState"]["dirtyFields"],
  save: (patch: UpdateProjectInput) => Promise<T>,
  reset: ProjectEditForm["reset"],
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
