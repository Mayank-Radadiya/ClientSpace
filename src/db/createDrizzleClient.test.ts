import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDrizzleClient, db, withSystemRLS } from "./createDrizzleClient";
import { resolveRequestContext } from "./requestContext";
import { projects } from "./schema";

vi.mock("./index", () => ({ db: { transaction: vi.fn(), select: vi.fn() } }));
vi.mock("./requestContext", () => ({ resolveRequestContext: vi.fn() }));

const execute = vi.fn();
const tx = { execute, _: { session: {} } };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db.transaction).mockImplementation(async (callback) => {
    return callback(tx as unknown as Parameters<typeof callback>[0]);
  });
});

describe("database transaction context", () => {
  it("sets a transaction-local service role and clears user identity without resolving a session", async () => {
    const operation = vi.fn().mockResolvedValue("receipt");
    await expect(withSystemRLS(operation)).resolves.toBe("receipt");

    expect(resolveRequestContext).not.toHaveBeenCalled();
    const { sql } = new PgDialect().sqlToQuery(execute.mock.calls[0]![0]);
    expect(sql).toContain("set_config('role', 'service_role', true)");
    expect(sql).toContain("set_config('app.current_org_id', '', true)");
    expect(sql).toContain("set_config('app.current_user_id', '', true)");
    expect(sql).toContain("set_config('request.jwt.claim.sub', '', true)");
    expect(sql).toContain(
      "set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true)",
    );
    expect(execute).toHaveBeenCalledBefore(operation);
    expect(operation).toHaveBeenCalledWith(tx);
  });

  it("does not run the operation if service-role setup fails", async () => {
    execute.mockRejectedValueOnce(new Error("role unavailable"));
    const operation = vi.fn();
    await expect(withSystemRLS(operation)).rejects.toThrow("role unavailable");
    expect(operation).not.toHaveBeenCalled();
    expect(resolveRequestContext).not.toHaveBeenCalled();
  });

  it("resolves the session only for callers that omit an explicit user context", async () => {
    await expect(
      createDrizzleClient({ userId: "user", orgId: "org" }),
    ).resolves.toBeDefined();
    expect(resolveRequestContext).not.toHaveBeenCalled();

    vi.mocked(resolveRequestContext).mockResolvedValueOnce(null);
    await expect(createDrizzleClient()).rejects.toThrow("Unauthorized");
    expect(resolveRequestContext).toHaveBeenCalledOnce();
  });

  it.each(["await", "execute"] as const)(
    "rejects %s before running a query if its session cannot be replaced",
    async (method) => {
      const rows = [{ id: "project-1" }];
      const runQuery = vi.fn(async () => rows);
      const query = Object.defineProperty(
        {
          then: (resolve: (result: typeof rows) => void) =>
            runQuery().then(resolve),
          execute: runQuery,
        },
        "session",
        { value: {}, writable: false },
      );
      vi.mocked(db.select).mockReturnValue({
        from: () => query,
      } as unknown as ReturnType<typeof db.select>);

      const client = await createDrizzleClient({
        userId: "user",
        orgId: "org",
      });
      const builder = client.select().from(projects);
      const result =
        method === "await" ? Promise.resolve(builder) : builder.execute();

      await expect(result).rejects.toThrow(
        "Could not bind query to RLS transaction",
      );
      expect(runQuery).not.toHaveBeenCalled();
    },
  );
});
