import { expect, it } from "vitest";
import { hydrateMilestone } from "./milestone-record";

it("hydrates in-progress milestones with priority, notes and saved subtasks", () => {
  const result = hydrateMilestone({
    id: "milestone",
    orgId: "org",
    projectId: "project",
    title: "Review",
    description: "Send for approval",
    dueDate: "2026-12-25",
    completed: false,
    completedAt: null,
    order: 1,
    priority: "urgent",
    status: "in_progress",
    subTasks: [
      { id: "a", title: "Proofread", completed: true },
      { id: "b", label: "Send draft", completed: false },
    ],
  });
  expect(result).toMatchObject({
    description: "Send for approval",
    status: "in_progress",
    priority: "urgent",
    sub_tasks: [
      { id: "a", title: "Proofread", completed: true },
      { id: "b", title: "Send draft", completed: false },
    ],
  });
});
