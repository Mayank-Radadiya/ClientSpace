import { describe, expect, it } from "vitest";
import { advanceNextRun, calendarAnchor } from "./recurrence";

describe("recurring invoice calculations", () => {
  it.each([
    ["2025-01-31T14:45:00.000Z", "2025-02-01", "2025-02-28T14:45:00.000Z"],
    ["2024-01-31T14:45:00.000Z", "2024-02-01", "2024-02-29T14:45:00.000Z"],
    ["2024-02-29T14:45:00.000Z", "2024-03-01", "2024-03-31T14:45:00.000Z"],
    ["2024-01-31T14:45:00.000Z", "2024-05-04", "2024-05-31T14:45:00.000Z"],
  ])("advances month-end from %s", (nextRun, now, expected) => {
    expect(
      advanceNextRun(
        new Date(nextRun),
        "monthly",
        1,
        new Date(now),
        calendarAnchor(new Date(nextRun)),
      ).toISOString(),
    ).toBe(expected);
  });
});
