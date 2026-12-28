import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { ping, pool } = vi.hoisted(() => ({ ping: vi.fn(), pool: vi.fn() }));
vi.mock("@/lib/redis", () => ({ getRedis: () => ({ ping }) }));
vi.mock("@/db/pool", () => ({ pool }));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it.each([
  ["ok", "ok", 200],
  ["error", "ok", 503],
  ["ok", "error", 503],
  ["error", "error", 503],
] as const)(
  "reports database %s and Redis %s without disclosing errors",
  async (database, redis, code) => {
    const failure = new Error("internal connection details");
    if (database === "ok") pool.mockResolvedValue([{ ready: 1 }]);
    else pool.mockRejectedValue(failure);
    if (redis === "ok") ping.mockResolvedValue("PONG");
    else ping.mockRejectedValue(failure);
    const response = await GET();
    expect(response.status).toBe(code);
    expect(await response.json()).toEqual({
      status: code === 200 ? "ok" : "degraded",
      checks: { database, redis },
    });
  },
);

it.each(["database", "redis"])(
  "bounds a stalled %s probe",
  async (dependency) => {
    vi.useFakeTimers();
    const stalled = Object.assign(new Promise(() => {}), { cancel: vi.fn() });
    pool.mockReturnValue(dependency === "database" ? stalled : [{ ready: 1 }]);
    ping.mockReturnValue(dependency === "redis" ? stalled : "PONG");
    const pending = GET();
    await vi.advanceTimersByTimeAsync(1500);
    const response = await pending;
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "degraded",
      checks: { database: "ok", redis: "ok", [dependency]: "error" },
    });
    if (dependency === "database")
      expect(stalled.cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it("rejects an unexpected ping reply", async () => {
  pool.mockResolvedValue([{ ready: 1 }]);
  ping.mockResolvedValue("unexpected");
  expect((await GET()).status).toBe(503);
});
