import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

/** Report readiness based on the Redis probe. */
export async function GET() {
  try {
    if ((await getRedis().ping()) === "PONG") {
      return NextResponse.json({ status: "ok", checks: { redis: "ok" } });
    }
  } catch {
    console.error("[healthcheck] Redis ping failed");
  }
  return NextResponse.json(
    { status: "degraded", checks: { redis: "error" } },
    { status: 503 },
  );
}
