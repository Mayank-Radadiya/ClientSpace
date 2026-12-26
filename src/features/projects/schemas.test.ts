import { expect, it } from "vitest";
import { projectSchema, updateProjectSchema } from "./schemas";

it("keeps create defaults out of project patches", () => {
  const patch = updateProjectSchema.parse({ name: "Renamed" });
  expect(patch).toEqual({ name: "Renamed" });
  expect(updateProjectSchema.parse({ tags: [] })).toEqual({ tags: [] });
  expect(
    projectSchema.parse({
      clientId: "00000000-0000-4000-8000-000000000001",
      name: "New project",
      description: "",
      startDate: null,
      deadline: "2099-01-01",
    }),
  ).toMatchObject({ status: "not_started", priority: "medium", tags: [] });
});
