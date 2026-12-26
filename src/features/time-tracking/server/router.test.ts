import { beforeEach, describe, expect, it } from "vitest";
import { a, b, dualMember } from "../../../../tests/isolation/fixtures";
import { become, resetRuntime } from "../../../../tests/isolation/runtime";
import { appRouter } from "@/lib/trpc/root";

const time = appRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
}).timeTracking;
const entry = {
  projectId: a.project,
  description: "Design handoff",
  durationMinutes: 45,
  hourlyRateCents: 5000,
  currency: "USD",
  billable: true,
  entryDate: "2030-01-01",
};

beforeEach(resetRuntime);

describe("time tracking API access", () => {
  it.each([
    ["list projects", () => time.listProjects({})],
    ["list entries", () => time.listEntries({})],
    ["get project burn", () => time.getProjectBurn({ projectId: a.project })],
    ["log entry", () => time.logEntry(entry)],
    ["update entry", () => time.updateEntry({ id: a.invoice, ...entry })],
    ["delete entry", () => time.deleteEntry({ id: a.invoice })],
    [
      "set budget",
      () => time.updateBudget({ projectId: a.project, budgetMinutes: 90 }),
    ],
    [
      "convert entries",
      () =>
        time.convertToInvoice({ projectId: a.project, entryIds: [a.invoice] }),
    ],
  ] as const)("denies clients who try to %s", async (_, request) => {
    become(a.clientUser);
    await expect(request()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("uses the active workspace role even when the user owns another workspace", async () => {
    become(dualMember, b.id);
    await expect(
      time.convertToInvoice({ projectId: b.project, entryIds: [b.invoice] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      time.updateBudget({ projectId: b.project, budgetMinutes: 90 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects time queries keyed to a previously active workspace", async () => {
    become(dualMember, b.id);
    const scope = `${a.id}/${dualMember}/owner`;
    const request = { scope, projectId: a.project };
    await expect(time.listEntries(request)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(time.getProjectBurn(request)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(time.listProjects({ scope })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it.each([
    { durationMinutes: 0 },
    { durationMinutes: 1441 },
    { durationMinutes: 1.5 },
    { hourlyRateCents: -1 },
    { hourlyRateCents: 10.5 },
    { currency: "usd" },
    { currency: "USDD" },
    { entryDate: "2030-02-31" },
    { userId: a.owner },
    { billedInvoiceId: b.invoice },
  ])(
    "rejects invalid or server-owned fields on create: %j",
    async (override) => {
      become(a.member);
      await expect(
        time.logEntry({ ...entry, ...override }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    },
  );

  it("rejects a foreign billed invoice supplied on update", async () => {
    become(a.owner);
    const input = { ...entry, id: a.invoice, billedInvoiceId: b.invoice };
    await expect(time.updateEntry(input)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
