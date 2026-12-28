import { become, resetRuntime, integrations } from "./runtime";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { a, b, seedIsolationFixtures } from "./fixtures";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  installStorageLock,
  stopIsolationDatabase,
} from "./database";

const transport = vi.hoisted(() => ({ post: vi.fn(), after: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: transport.after,
}));
vi.mock("@/features/webhooks/server/transport", async (original) => ({
  ...(await original<typeof import("@/features/webhooks/server/transport")>()),
  postOutboundWebhook: transport.post,
}));

async function createCallerFactory() {
  const { webhooksRouter } = await import("@/features/webhooks/server/router");
  return webhooksRouter.createCaller({
    userId: b.owner,
    orgId: b.id,
    role: "owner",
    activeOrgId: b.id,
    availableOrgs: [],
  });
}

const createInput = {
  expectedOrgId: a.id,
  url: "https://example.com/hook",
  events: ["invoice.paid" as const],
};

describe.runIf(hasPostgres18)("webhooks on disposable PostgreSQL 18", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
    await installStorageLock();
    const connection = await sql.reserve();
    try {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../supabase/migrations/phase13-p4-features-rls.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
    } finally {
      connection.release();
    }
  }, 30_000);
  afterAll(stopIsolationDatabase);

  beforeEach(() => {
    resetRuntime();
    vi.stubEnv(
      "WEBHOOK_ENCRYPTION_KEY",
      Buffer.alloc(32, 7).toString("base64"),
    );
    vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
    transport.post.mockReset();
    transport.after.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([a.member, a.clientUser])(
    "rejects non-admin member %s",
    async (userId) => {
      const caller = await createCallerFactory();
      become(userId, a.id);
      await expect(caller.list({ workspaceOrgId: a.id })).rejects.toMatchObject(
        { code: "FORBIDDEN" },
      );
      await expect(caller.create(createInput)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    },
  );

  it.each(["", "malformed", b.id])(
    "rejects an unverified active workspace %s",
    async (orgId) => {
      const caller = await createCallerFactory();
      become(a.owner, orgId);
      await expect(caller.list({ workspaceOrgId: a.id })).rejects.toMatchObject(
        { code: "FORBIDDEN" },
      );
    },
  );

  it("uses authenticated projections and exposes a new secret only on create and rotation within the tenant", async () => {
    const caller = await createCallerFactory();
    become(a.owner, a.id);
    const created = await caller.create(createInput);
    expect(created.secret).toMatch(/^whsec_/);
    const rows = await caller.list({ workspaceOrgId: a.id });
    expect(rows.items).toContainEqual(
      expect.objectContaining({ id: created.subscription.id }),
    );
    expect(JSON.stringify(rows)).not.toContain(created.secret);
    expect(Object.keys(rows.items[0] ?? {})).not.toContain(
      "signingSecretCiphertext",
    );
    const [stored] =
      await sql`SELECT signing_secret_ciphertext, secret_prefix FROM webhook_subscriptions WHERE id = ${created.subscription.id}`;
    expect(stored?.signing_secret_ciphertext).not.toContain(created.secret);
    expect(stored?.secret_prefix).toBe("whsec_");

    become(b.admin, b.id);
    expect(
      (await caller.list({ workspaceOrgId: b.id })).items,
    ).not.toContainEqual(
      expect.objectContaining({ id: created.subscription.id }),
    );
    await expect(
      caller.rotate({ id: created.subscription.id, expectedOrgId: b.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      caller.toggle({
        id: created.subscription.id,
        active: false,
        expectedOrgId: b.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      caller.remove({ id: created.subscription.id, expectedOrgId: b.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    become(a.admin, a.id);
    const rotated = await caller.rotate({
      id: created.subscription.id,
      expectedOrgId: a.id,
    });
    expect(rotated.secret).not.toBe(created.secret);
    expect(
      JSON.stringify(await caller.list({ workspaceOrgId: a.id })),
    ).not.toContain(rotated.secret);
    await caller.remove({ id: created.subscription.id, expectedOrgId: a.id });
  });

  it("keeps Slack setup and its test scoped to the current workspace", async () => {
    const caller = await createCallerFactory();
    become(a.admin, a.id);
    const destination = "https://hooks.slack.com/services/fake/test/value";
    integrations.fetch.mockResolvedValueOnce(new Response("ok"));
    await expect(
      caller.saveSlack({ url: destination, expectedOrgId: a.id }),
    ).resolves.toEqual({ ok: true });
    const [saved] =
      await sql`SELECT slack_webhook_url FROM organizations WHERE id = ${a.id}`;
    expect(saved?.slack_webhook_url).toMatch(/^enc:v1:/);
    expect(saved?.slack_webhook_url).not.toContain(destination);
    await expect(caller.slackStatus({ workspaceOrgId: a.id })).resolves.toEqual(
      { connected: true },
    );
    await expect(caller.testSlack({ expectedOrgId: a.id })).resolves.toEqual({
      ok: true,
    });
    expect(integrations.fetch).toHaveBeenCalledOnce();
    become(b.admin, b.id);
    await expect(caller.slackStatus({ workspaceOrgId: b.id })).resolves.toEqual(
      { connected: true },
    );
    const [otherOrg] =
      await sql`SELECT slack_webhook_url FROM organizations WHERE id = ${b.id}`;
    expect(otherOrg?.slack_webhook_url).not.toBe(destination);
    become(a.admin, a.id);
    await caller.saveSlack({ url: "", expectedOrgId: a.id });
    await expect(caller.slackStatus({ workspaceOrgId: a.id })).resolves.toEqual(
      { connected: false },
    );
  });

  it("lets a portal client request changes without granting access to the activity log", async () => {
    const { updateAssetStatusAction } =
      await import("@/features/portal/server/actions");
    become(a.clientUser, a.id);
    try {
      await expect(
        updateAssetStatusAction({
          assetId: a.asset,
          projectId: a.project,
          status: "changes_requested",
        }),
      ).resolves.toEqual({ success: true });
      const [row] =
        await sql`SELECT approval_status FROM assets WHERE id = ${a.asset}`;
      expect(row?.approval_status).toBe("changes_requested");
      const run = transport.after.mock.calls[0]?.[0] as
        | (() => Promise<void>)
        | undefined;
      expect(run).toBeTypeOf("function");
      await run?.();
      expect(integrations.send).toHaveBeenCalledWith([
        expect.objectContaining({
          name: "webhooks/event",
          data: expect.objectContaining({
            type: "file.changes_requested",
            orgId: a.id,
            entityId: a.asset,
          }),
        }),
      ]);
    } finally {
      await sql`UPDATE assets SET approval_status = 'pending_review' WHERE id = ${a.asset}`;
    }
  });

  it("publishes a bulk file event after the approval commits", async () => {
    const { portalRouter } = await import("@/features/portal/server/router");
    const caller = portalRouter.createCaller({
      userId: b.owner,
      orgId: b.id,
      role: "owner",
      availableOrgs: [],
    });
    become(a.clientUser, a.id);
    try {
      await expect(
        caller.bulkApproveForProject({ projectId: a.project }),
      ).resolves.toEqual({
        success: true,
        approvedCount: 1,
        approvedIds: [a.asset],
      });
      expect(integrations.send).not.toHaveBeenCalled();
      const [row] =
        await sql`SELECT approval_status FROM assets WHERE id = ${a.asset}`;
      expect(row?.approval_status).toBe("approved");
      const run = transport.after.mock.calls[0]?.[0] as
        | (() => Promise<void>)
        | undefined;
      expect(run).toBeTypeOf("function");
      await run?.();
      expect(integrations.send).toHaveBeenCalledExactlyOnceWith([
        expect.objectContaining({
          name: "webhooks/event",
          data: expect.objectContaining({
            type: "file.approved",
            orgId: a.id,
            entityId: a.asset,
          }),
        }),
      ]);
    } finally {
      await sql`UPDATE assets SET approval_status = 'pending_review' WHERE id = ${a.asset}`;
    }
  });

  it.each([
    { status: "paid", intent: "pi_original" },
    { status: "sent", intent: "pi_replacement" },
  ])(
    "delivers a signed historical failure without Slack after the invoice changes (%o)",
    async ({ status, intent }) => {
      const { buildWebhookEvent } =
        await import("@/features/webhooks/server/events");
      const { dispatchWebhookEvent } =
        await import("@/inngest/functions/webhooks/dispatch");
      const { attemptDelivery } =
        await import("@/features/webhooks/server/deliveries");
      const caller = await createCallerFactory();
      become(b.owner, b.id);
      const { subscription, secret } = await caller.create({
        ...createInput,
        expectedOrgId: b.id,
        events: ["invoice.payment_failed"],
      });
      try {
        await sql`UPDATE invoices SET status = ${status}, stripe_payment_intent_id = ${intent} WHERE id = ${b.invoice}`;
        const event = buildWebhookEvent({
          type: "invoice.payment_failed",
          orgId: b.id,
          entityId: b.invoice,
          occurredAt: new Date(Date.now() + 100).toISOString(),
        });
        const step = {
          run: vi
            .fn()
            .mockImplementation((_name, run: () => Promise<unknown>) => run()),
          sendEvent: vi.fn(),
        };
        await expect(
          dispatchWebhookEvent(
            { ...event, slackPaymentIntentId: "pi_original" },
            step,
          ),
        ).resolves.toEqual({ queued: 1, slack: "skipped" });
        expect(integrations.fetch).not.toHaveBeenCalled();
        const delivery = step.sendEvent.mock.calls[0]?.[1][0];
        transport.post.mockResolvedValueOnce({ status: 200 });
        const attemptAt = new Date(Date.now() + 1_000);
        await expect(attemptDelivery(delivery.data, attemptAt)).resolves.toBe(
          "delivered",
        );
        const body = JSON.stringify(event);
        const timestamp = Math.floor(attemptAt.getTime() / 1000);
        const digest = createHmac("sha256", secret)
          .update(`${timestamp}.${body}`)
          .digest("hex");
        expect(transport.post).toHaveBeenCalledExactlyOnceWith(
          createInput.url,
          body,
          {
            "X-ClientSpace-Signature": `t=${timestamp},v1=${digest}`,
            "X-ClientSpace-Event": "invoice.payment_failed",
            "X-ClientSpace-Delivery": event.id,
          },
        );
      } finally {
        await sql`UPDATE invoices SET status = 'sent', stripe_payment_intent_id = NULL WHERE id = ${b.invoice}`;
        await caller.remove({ id: subscription.id, expectedOrgId: b.id });
      }
    },
  );

  it("keeps a manual retry to one attempt after a signing error blocked the first POST", async () => {
    const { buildWebhookEvent } =
      await import("@/features/webhooks/server/events");
    const { queueDeliveries, attemptDelivery } =
      await import("@/features/webhooks/server/deliveries");
    const caller = await createCallerFactory();
    become(b.owner, b.id);
    const { subscription } = await caller.create({
      ...createInput,
      expectedOrgId: b.id,
    });
    const now = new Date(Date.now() + 100);
    const event = buildWebhookEvent({
      type: "invoice.paid",
      orgId: b.id,
      entityId: b.invoice,
      occurredAt: now.toISOString(),
    });
    const [ref] = await queueDeliveries(event, now);
    if (!ref) throw new Error("No delivery queued");
    const key = process.env.WEBHOOK_ENCRYPTION_KEY;
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", undefined);
    await attemptDelivery(ref, now);
    expect(transport.post).not.toHaveBeenCalled();
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", key);
    await caller.retry({ id: ref.id, expectedOrgId: b.id });
    transport.post.mockResolvedValue({
      status: 503,
      error: "http_error",
      retryable: true,
    });
    await attemptDelivery(ref, now);
    const [row] = (
      await caller.history({
        workspaceOrgId: b.id,
        subscriptionId: subscription.id,
      })
    ).items;
    expect(row).toMatchObject({
      attemptCount: 1,
      status: "failed",
      nextRetryAt: null,
    });
    await caller.remove({ id: subscription.id, expectedOrgId: b.id });
  });

  it("deduplicates deliveries, records bounded backoff, and reuses the event ID for a manual retry", async () => {
    const { buildWebhookEvent } =
      await import("@/features/webhooks/server/events");
    const { queueDeliveries, attemptDelivery } =
      await import("@/features/webhooks/server/deliveries");
    const caller = await createCallerFactory();
    become(a.owner, a.id);
    const { subscription } = await caller.create(createInput);
    const now = new Date(Date.now() + 100);
    const event = buildWebhookEvent({
      type: "invoice.paid",
      orgId: a.id,
      entityId: a.invoice,
      occurredAt: now.toISOString(),
    });
    const [queued] = await queueDeliveries(event, now);
    if (!queued) throw new Error("No delivery queued");
    const { id } = queued;
    await queueDeliveries(event, now);
    const [count] =
      await sql`SELECT count(*)::int AS total FROM webhook_deliveries WHERE event_id = ${event.id}`;
    expect(count?.total).toBe(1);

    const ref = { id, orgId: a.id };
    transport.post.mockResolvedValue({
      status: 503,
      error: "http_error",
      retryable: true,
    });
    await Promise.all([attemptDelivery(ref, now), attemptDelivery(ref, now)]);
    expect(transport.post).toHaveBeenCalledOnce();
    const [first] = (
      await caller.history({
        workspaceOrgId: a.id,
        subscriptionId: subscription.id,
      })
    ).items;
    expect(first).toMatchObject({
      attemptCount: 1,
      status: "failed",
      responseStatus: 503,
      nextRetryAt: new Date(now.getTime() + 60_000),
    });
    await attemptDelivery(ref, new Date(now.getTime() + 1_000));
    expect(transport.post).toHaveBeenCalledOnce();

    for (const minutes of [1, 3, 7, 15]) {
      await attemptDelivery(ref, new Date(now.getTime() + minutes * 60_000));
    }
    const [last] = (
      await caller.history({
        workspaceOrgId: a.id,
        subscriptionId: subscription.id,
      })
    ).items;
    expect(last).toMatchObject({
      attemptCount: 5,
      status: "failed",
      nextRetryAt: null,
    });
    await attemptDelivery(ref, new Date());
    expect(transport.post).toHaveBeenCalledTimes(5);

    become(b.owner, b.id);
    await expect(
      caller.history({ workspaceOrgId: b.id, subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ items: [] });
    await expect(
      caller.retry({ id, expectedOrgId: b.id }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    become(a.owner, a.id);
    transport.post.mockResolvedValueOnce({ status: 200 });
    await caller.retry({ id, expectedOrgId: a.id });
    await attemptDelivery(ref, new Date(Date.now() + 1_000));
    expect(transport.post).toHaveBeenLastCalledWith(
      createInput.url,
      expect.any(String),
      expect.objectContaining({
        "X-ClientSpace-Delivery": event.id,
        "X-ClientSpace-Event": event.type,
      }),
    );
    const [delivered] = (
      await caller.history({
        workspaceOrgId: a.id,
        subscriptionId: subscription.id,
      })
    ).items;
    expect(delivered).toMatchObject({
      attemptCount: 6,
      status: "delivered",
      lastError: null,
      deliveredAt: expect.any(Date),
    });
    await caller.remove({ id: subscription.id, expectedOrgId: a.id });
  });
});
