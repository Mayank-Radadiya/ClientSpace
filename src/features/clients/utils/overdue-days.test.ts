import { describe, expect, it } from "vitest";
import { getOldestOverdueDays } from "./overdue-days";

const today = new Date("2026-04-02T00:01:00.000Z");

describe("getOldestOverdueDays", () => {
  it("uses the oldest real due date across sent and overdue invoices", () => {
    expect(
      getOldestOverdueDays(
        [
          { status: "overdue", dueDate: "2026-03-20" },
          { status: "sent", dueDate: new Date("2026-03-01T23:59:00.000Z") },
          { status: "paid", dueDate: "2026-01-01" },
          { status: "draft", dueDate: "2026-01-01" },
        ],
        today,
      ),
    ).toBe(32);
  });

  it("counts calendar days as soon as the due day has passed", () => {
    expect(
      getOldestOverdueDays([{ status: "sent", dueDate: "2026-04-01" }], today),
    ).toBe(1);
  });

  it("ignores invalid and missing dates and returns zero for current or future dates", () => {
    expect(
      getOldestOverdueDays(
        [
          { status: "overdue", dueDate: null },
          { status: "overdue", dueDate: "invalid" },
          { status: "overdue", dueDate: "2026-02-30" },
          { status: "sent", dueDate: "2026-04-02" },
          { status: "sent", dueDate: "2026-04-03" },
        ],
        today,
      ),
    ).toBe(0);
  });
});
