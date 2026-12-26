import { describe, expect, it } from "vitest";
import { paginateProjects, projectListInput } from "./projectPagination";

const rows = Array.from({ length: 51 }, (_, index) => ({
  cursorTime: "2026-12-25T06:12:32.123456Z",
  id: `00000000-0000-4000-8000-${String(51 - index).padStart(12, "0")}`,
}));

describe("project keyset pages", () => {
  it("keeps project 51 on the next page and preserves timestamp precision", () => {
    const page = paginateProjects(rows, 50);
    expect(page.items).toEqual(rows.slice(0, 50));
    expect(page.nextCursor).toBe(`${rows[49]!.cursorTime}/${rows[49]!.id}`);
    expect(projectListInput.parse({ cursor: page.nextCursor }).cursor).toBe(
      page.nextCursor,
    );
  });

  it("leaves the cursor unset at the end of a full page", () => {
    expect(paginateProjects(rows.slice(0, 50), 50).nextCursor).toBeUndefined();
  });
});
