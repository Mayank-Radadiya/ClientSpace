import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

it("has no tracked imports or exports of the retired sidebar and board", () => {
  const paths = "ClientSidebar|client-sidebar/|KanbanBoard";
  const result = spawnSync(
    "git",
    [
      "grep",
      "-nE",
      `(from|import|require).*[\"']([^\"']*/)?(${paths})`,
      "--",
      "src",
      "tests",
      "e2e",
    ],
    { encoding: "utf8" },
  );

  expect(result.error).toBeUndefined();
  expect(result.stdout).toBe("");
  expect(result.status).toBe(1);
});
