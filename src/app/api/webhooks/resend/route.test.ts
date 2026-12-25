import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { pool, insert, rows } = vi.hoisted(() => {
  const insert = vi.fn();
  const rows = vi.fn();
  const pool = vi.fn(
    (first: TemplateStringsArray | unknown[], ...args: unknown[]) =>
      "raw" in first ? insert(first, ...args) : rows(first, ...args),
  );
  return { pool, insert, rows };
});
vi.mock("@/db/pool", () => ({ pool }));

const key = Buffer.from("synthetic webhook signing key");
const secret = `whsec_${key.toString("base64")}`;
const id = "msg_fixture";
const payload = JSON.stringify(
  {
    type: "email.bounced",
    data: {
      to: ["Bounced@example.com", "bounced@example.com", "other@example.com"],
      bounce: { type: "Permanent", subType: "MessageRejected" },
    },
  },
  null,
  2,
);

function signedRequest(
  body = payload,
  {
    age = 0,
    omit,
    invalid = false,
  }: { age?: number; omit?: string; invalid?: boolean } = {},
) {
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  const signature = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${invalid ? body + " " : body}`)
    .digest("base64");
  const headers = new Headers({
    "svix-id": id,
    "svix-timestamp": timestamp,
    "svix-signature": `v2,ignored v1,invalid v1,${signature}`,
  });
  if (omit) headers.delete(omit);
  return new NextRequest("http://localhost/api/webhooks/resend", {
    method: "POST",
    body,
    headers,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T00:00:00Z"));
  vi.resetAllMocks();
  vi.stubEnv("RESEND_WEBHOOK_SECRET", secret);
  insert.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Resend webhook", () => {
  it("verifies the raw body and inserts unique normalized recipients in one statement", async () => {
    const response = await POST(signedRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(rows).toHaveBeenCalledWith(
      [
        {
          id: expect.stringMatching(/^[a-f0-9]{32}$/),
          email: "bounced@example.com",
          reason: "MessageRejected",
          bounce_type: "permanent",
        },
        {
          id: expect.stringMatching(/^[a-f0-9]{32}$/),
          email: "other@example.com",
          reason: "MessageRejected",
          bounce_type: "permanent",
        },
      ],
      "id",
      "email",
      "reason",
      "bounce_type",
    );
    expect(insert).toHaveBeenCalledOnce();
    expect(insert.mock.calls[0]?.[0].join("")).toContain(
      "ON CONFLICT (id) DO NOTHING",
    );
  });

  it.each([undefined, "", "whsec_!!!"])(
    "fails closed when the secret is %s",
    async (value) => {
      vi.stubEnv("RESEND_WEBHOOK_SECRET", value);
      expect((await POST(signedRequest())).status).toBe(503);
      expect(pool).not.toHaveBeenCalled();
    },
  );

  it.each(["svix-id", "svix-timestamp", "svix-signature"])(
    "requires %s",
    async (omit) => {
      expect((await POST(signedRequest(payload, { omit }))).status).toBe(401);
      expect(pool).not.toHaveBeenCalled();
    },
  );

  it.each([301, -301])(
    "rejects a signed timestamp offset by %s seconds before reading the body",
    async (age) => {
      const request = signedRequest(payload, { age });
      const body = vi.spyOn(request, "body", "get");
      expect((await POST(request)).status).toBe(401);
      expect(body).not.toHaveBeenCalled();
      expect(request.bodyUsed).toBe(false);
      expect(pool).not.toHaveBeenCalled();
    },
  );

  it("rejects a timestamp that expires while the body streams", async () => {
    const headers = signedRequest(payload, { age: 300 }).headers;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        vi.setSystemTime(Date.now() + 1000);
        controller.enqueue(new TextEncoder().encode(payload));
        controller.close();
      },
    });
    const init = { method: "POST", body, headers, duplex: "half" as const };

    const result = await POST(
      new NextRequest("http://localhost/api/webhooks/resend", init),
    );
    expect(result.status).toBe(401);
    expect(await result.json()).toEqual({ error: "invalid timestamp" });
    expect(pool).not.toHaveBeenCalled();
  });

  it("rejects an oversized body while streaming, regardless of content-length", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(256 * 1024));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });
    const headers = new Headers(signedRequest().headers);
    headers.set("content-length", "1");
    const init = { method: "POST", body, headers, duplex: "half" as const };
    const request = new NextRequest(
      "http://localhost/api/webhooks/resend",
      init,
    );

    expect((await POST(request)).status).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(pool).not.toHaveBeenCalled();
  });

  it("accepts a Transient bounce and records it as transient", async () => {
    const response = await POST(
      signedRequest(
        JSON.stringify({
          type: "email.bounced",
          data: {
            to: ["temporary@example.com"],
            bounce: { type: "Transient", subType: "MailboxFull" },
          },
        }),
      ),
    );
    expect(response.status).toBe(200);
    expect(rows.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({
        bounce_type: "transient",
        reason: "MailboxFull",
      }),
    ]);
  });

  it("rejects a signature for a different raw body", async () => {
    expect((await POST(signedRequest(payload, { invalid: true }))).status).toBe(
      401,
    );
    expect(pool).not.toHaveBeenCalled();
  });

  it("acknowledges unrelated events without persisting them", async () => {
    expect(
      (await POST(signedRequest('{"type":"email.delivered"}'))).status,
    ).toBe(200);
    expect(pool).not.toHaveBeenCalled();
  });

  it("rejects invalid recipients", async () => {
    const request = signedRequest(
      '{"type":"email.bounced","data":{"to":[false]}}',
    );
    expect((await POST(request)).status).toBe(400);
    expect(pool).not.toHaveBeenCalled();
  });

  it("fails persistence safely and gives the retry the same record ids", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    insert.mockRejectedValueOnce(new Error("bounced@example.com"));
    const failed = await POST(signedRequest());
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "bounce persistence failed" });
    expect(log.mock.calls).toEqual([
      ["[resend-webhook] Failed to record bounce"],
    ]);
    expect((await POST(signedRequest())).status).toBe(200);
    expect(rows.mock.calls[0]).toEqual(rows.mock.calls[1]);
  });
});
