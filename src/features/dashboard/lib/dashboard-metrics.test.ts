import { describe, expect, it } from "vitest";
import {
  getDashboardMetrics,
  summarizeRecentProjectStatuses,
} from "./dashboard-metrics";

describe("getDashboardMetrics", () => {
  it("uses current inputs and neutral labels when no historical comparison is available", () => {
    expect(
      getDashboardMetrics({
        revenueByCurrency: [
          { currency: "EUR", amountCents: 10_000 },
          { currency: "USD", amountCents: 123_456 },
        ],
        outstandingByCurrency: [],
        activeProjects: 3,
        activeClients: 2,
      }).map(({ key, ...display }) => [key, display]),
    ).toEqual([
      [
        "paid",
        {
          label: "Paid invoice amount",
          value: "EUR\u00a0100.00 · USD\u00a01,234.56",
          sub: "By invoice currency",
        },
      ],
      [
        "outstanding",
        {
          label: "Draft and sent invoice amount",
          value: "—",
          sub: "By invoice currency",
        },
      ],
      [
        "projects",
        { label: "Active projects", value: 3, sub: "Non-archived projects" },
      ],
      [
        "clients",
        { label: "Active clients", value: 2, sub: "Current organization" },
      ],
    ]);
  });
});

describe("summarizeRecentProjectStatuses", () => {
  it("counts only the supplied recent projects and states the scope", () => {
    expect(
      summarizeRecentProjectStatuses([
        { status: "in_progress" },
        { status: "not_started" },
        { status: "in_progress" },
        { status: "completed" },
      ]),
    ).toEqual({
      scopeLabel: "Status of 4 recent projects",
      slices: [
        { name: "in_progress", value: 2 },
        { name: "not_started", value: 1 },
        { name: "completed", value: 1 },
      ],
    });
  });

  it("uses the singular for a one-project sample", () => {
    expect(summarizeRecentProjectStatuses([{ status: "review" }])).toEqual({
      scopeLabel: "Status of 1 recent project",
      slices: [{ name: "review", value: 1 }],
    });
  });

  it("leaves the chart empty when there are no recent projects", () => {
    expect(summarizeRecentProjectStatuses([])).toEqual({
      scopeLabel: "Status of 0 recent projects",
      slices: [],
    });
  });
});
