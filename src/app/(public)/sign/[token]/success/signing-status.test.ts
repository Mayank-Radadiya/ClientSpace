import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { hashSigningToken } from "@/lib/contracts/signing-token";
import { getSigningStatus } from "./signing-status";

const { lookup, withSystemRLS } = vi.hoisted(() => ({
  lookup: vi.fn(),
  withSystemRLS: vi.fn(),
}));

vi.mock("@/db/createDrizzleClient", () => ({ withSystemRLS }));

const token = "10000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.resetAllMocks();
  withSystemRLS.mockImplementation((operation) =>
    operation({ query: { contracts: { findFirst: lookup } } }),
  );
});

it("rejects an invalid token without opening a system transaction", async () => {
  await expect(getSigningStatus("arbitrary-token")).resolves.toBe("invalid");
  expect(withSystemRLS).not.toHaveBeenCalled();
});

it("matches the digest and signing status without fetching document data", async () => {
  lookup.mockResolvedValue({ status: "signed" });
  await expect(getSigningStatus(token)).resolves.toBe("signed");
  expect(withSystemRLS).toHaveBeenCalledOnce();
  const { columns, where } = lookup.mock.calls[0]![0];
  expect(columns).toEqual({ status: true });
  const lookupSql = new PgDialect().sqlToQuery(where);
  expect(lookupSql.sql).toMatch(
    /"signing_token" = .+"status" = .+"signing_token_expires_at" > clock_timestamp\(\)/,
  );
  expect(lookupSql.params).toEqual([
    hashSigningToken(token),
    "signed",
    "sent",
    "viewed",
  ]);
});

it.each([
  [undefined, "invalid"],
  [{ status: "sent" }, "pending"],
  [{ status: "viewed" }, "pending"],
] as const)("reports the minimum status for %o", async (row, expected) => {
  lookup.mockResolvedValue(row);
  await expect(getSigningStatus(token)).resolves.toBe(expected);
});
