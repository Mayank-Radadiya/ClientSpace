import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { ping } = vi.hoisted(() => ({ ping: vi.fn() }));
vi.mock("@/lib/redis", () => ({ getRedis: () => ({ ping }) }));

afterEach(() => vi.restoreAllMocks());

it("reports readiness when Redis responds to PING", async () => {
  ping.mockResolvedValueOnce("PONG");
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    status: "ok",
    checks: { redis: "ok" },
  });
});

it("reports dependency failure without returning internal errors", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  ping.mockRejectedValueOnce(new Error("internal Redis detail"));
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    status: "degraded",
    checks: { redis: "error" },
  });
});
