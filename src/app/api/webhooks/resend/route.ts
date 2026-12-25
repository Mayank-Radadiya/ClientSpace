import { type NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pool } from "@/db/pool";

const TOLERANCE_SECONDS = 5 * 60;
const MAX_BODY_BYTES = 256 * 1024;
const eventSchema = z.object({ type: z.string() });
const bounceSchema = z.object({
  data: z.object({
    to: z.array(z.string().trim().max(320).email()).min(1).max(1000),
    bounce: z
      .object({
        type: z.string().trim().min(1).max(64).optional(),
        subType: z.string().max(256).optional(),
      })
      .optional(),
    bounce_type: z.enum(["permanent", "transient"]).optional(),
    bounce_code: z.string().max(256).optional(),
    bounce_reason: z.string().max(2048).optional(),
  }),
});

function decodeBase64(value: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const decoded = Buffer.from(value, "base64");
  const canonical = decoded.toString("base64");
  return value === canonical || value === canonical.replace(/=+$/, "")
    ? decoded
    : null;
}

function hasFreshTimestamp(timestamp: string): boolean {
  if (!/^\d+$/.test(timestamp)) return false;
  const sentAt = Number(timestamp);
  return (
    Number.isSafeInteger(sentAt) &&
    Math.abs(Math.floor(Date.now() / 1000) - sentAt) <= TOLERANCE_SECONDS
  );
}

async function readBoundedBody(req: NextRequest): Promise<Buffer | null> {
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, bytes);
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      if (value.byteLength > 0) chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function hasValidSignature(
  key: Buffer,
  id: string,
  timestamp: string,
  signatures: string,
  body: Buffer,
): boolean {
  const expected = createHmac("sha256", key)
    .update(`${id}.${timestamp}.`)
    .update(body)
    .digest();

  return signatures.split(/\s+/).some((entry) => {
    if (!entry.startsWith("v1,")) return false;
    const signature = decodeBase64(entry.slice(3));
    return (
      signature !== null &&
      signature.length === expected.length &&
      timingSafeEqual(signature, expected)
    );
  });
}

/** Verify provider authenticity before recording bounced addresses. */
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const key = secret && decodeBase64(secret.replace(/^whsec_/, ""));
  if (!key) {
    return NextResponse.json({ error: "webhook unavailable" }, { status: 503 });
  }

  const id = req.headers.get("svix-id");
  const timestamp = req.headers.get("svix-timestamp");
  const signatures = req.headers.get("svix-signature");
  if (!id || !timestamp || !signatures) {
    return NextResponse.json(
      { error: "missing signature headers" },
      { status: 401 },
    );
  }

  if (!hasFreshTimestamp(timestamp)) {
    return NextResponse.json({ error: "invalid timestamp" }, { status: 401 });
  }

  let body: Buffer | null;
  try {
    body = await readBoundedBody(req);
  } catch {
    return NextResponse.json({ error: "could not read body" }, { status: 400 });
  }
  if (!body) {
    return NextResponse.json({ error: "body too large" }, { status: 413 });
  }
  // The request may have expired while the body was streaming.
  if (!hasFreshTimestamp(timestamp)) {
    return NextResponse.json({ error: "invalid timestamp" }, { status: 401 });
  }
  if (!hasValidSignature(key, id, timestamp, signatures, body)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body.toString("utf8"));
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const event = eventSchema.safeParse(payload);
  if (!event.success) {
    return NextResponse.json({ error: "invalid event" }, { status: 400 });
  }
  if (event.data.type !== "email.bounced") {
    return NextResponse.json({ received: true });
  }

  const bounceEvent = bounceSchema.safeParse(payload);
  if (!bounceEvent.success) {
    return NextResponse.json(
      { error: "invalid bounce event" },
      { status: 400 },
    );
  }

  const data = bounceEvent.data.data;
  const recipients = [...new Set(data.to.map((email) => email.toLowerCase()))];
  const isPermanent =
    data.bounce?.type === undefined
      ? data.bounce_type === "permanent"
      : data.bounce.type === "Permanent";
  const rows = recipients.map((email) => ({
    // Use the existing UUID primary key to make this recipient write retry-safe.
    id: createHash("sha256")
      .update(JSON.stringify(["resend-bounce", id, email]))
      .digest("hex")
      .slice(0, 32),
    email,
    reason:
      data.bounce?.subType ??
      data.bounce_code ??
      data.bounce_reason ??
      "unknown",
    bounce_type: isPermanent ? "permanent" : "transient",
  }));

  try {
    // One statement persists the entire batch or lets Resend retry it in full.
    await pool`
      INSERT INTO bounced_emails ${pool(rows, "id", "email", "reason", "bounce_type")}
      ON CONFLICT (id) DO NOTHING
    `;
  } catch {
    console.error("[resend-webhook] Failed to record bounce");
    return NextResponse.json(
      { error: "bounce persistence failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
