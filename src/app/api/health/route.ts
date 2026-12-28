import { NextResponse } from "next/server";
import { pool } from "@/db/pool";
import { getRedis } from "@/lib/redis";

async function probe(check: (signal: AbortSignal) => Promise<boolean>) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ready = await Promise.race([
      check(controller.signal),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          resolve(false);
          controller.abort();
        }, 1000);
      }),
    ]);
    return ready ? "ok" : "error";
  } catch {
    return "error";
  } finally {
    clearTimeout(timer);
  }
}

/** Readiness requires both the application database and Redis. */
export async function GET() {
  const [database, redis] = await Promise.all([
    probe(async (signal) => {
      const query = pool`SELECT 1 AS ready`;
      signal.addEventListener("abort", () => query.cancel(), { once: true });
      const [row] = await query;
      return row?.ready === 1;
    }),
    probe(async () => (await getRedis().ping()) === "PONG"),
  ]);
  const ready = database === "ok" && redis === "ok";
  return NextResponse.json(
    { status: ready ? "ok" : "degraded", checks: { database, redis } },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
