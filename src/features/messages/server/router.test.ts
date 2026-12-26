import { readFileSync } from "node:fs";
import {
  become,
  integrations,
  resetRuntime,
} from "../../../../tests/isolation/runtime";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../../../tests/isolation/database";
import {
  a,
  b,
  seedIsolationFixtures,
  secondaryClient,
  secondaryProject,
} from "../../../../tests/isolation/fixtures";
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
import { appRouter } from "@/lib/trpc/root";
import { mutationRateLimiter } from "@/lib/redis";

const rpc = appRouter.createCaller({
  userId: a.owner,
  orgId: a.id,
  role: "owner",
  availableOrgs: [],
}).messages;
const subject = "Design feedback";
const body = "The intro is ready.";
const message = { subject, body };

describe.skipIf(!hasPostgres18)("messaging with real RLS", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
    await installStorageLock();
    const connection = await sql.reserve();
    try {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../../../supabase/migrations/phase13-p4-features-rls.sql",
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
  beforeEach(async () => {
    resetRuntime();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
    await sql`DELETE FROM message_threads`;
    become(b.owner, b.id);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("rejects signed-out calls", async () => {
    become(null);
    await expect(rpc.listThreads({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("scopes the team inbox and thread mutations to the active organization", async () => {
    const thread = await rpc.createThread({ ...message, clientId: b.client });
    become(a.owner, a.id);
    const own = await rpc.createThread({ ...message, clientId: a.client });
    expect((await rpc.listThreads({})).items.map((item) => item.id)).toEqual([
      own.id,
    ]);
    const threadId = thread!.id;
    for (const call of [
      () => rpc.getThread({ threadId }),
      () => rpc.sendMessage({ threadId, body }),
      () => rpc.markThreadRead({ threadId, messageId: own.messageId }),
    ])
      await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("scopes clients to their own client record within the same organization", async () => {
    const other = await rpc.createThread({
      ...message,
      clientId: secondaryClient,
    });
    become(b.clientUser, b.id);
    const own = await rpc.createThread({ ...message, projectId: b.project });
    expect((await rpc.listThreads({})).items.map((item) => item.id)).toEqual([
      own.id,
    ]);
    const threadId = other!.id;
    for (const call of [
      () => rpc.getThread({ threadId }),
      () => rpc.sendMessage({ threadId, body }),
      () => rpc.markThreadRead({ threadId, messageId: other!.messageId }),
      () => rpc.createThread({ ...message, clientId: secondaryClient }),
      () => rpc.createThread({ ...message, projectId: secondaryProject }),
    ])
      await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects an invalid target client or a project tied to a different client", async () => {
    await expect(
      rpc.createThread({ ...message, clientId: a.client }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.createThread({
        ...message,
        clientId: b.client,
        projectId: secondaryProject,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it.each(["archive", "revoke access", "revoke membership", "unlink"])(
    "rejects a client after %s",
    async (change) => {
      const thread = await rpc.createThread({ ...message, clientId: b.client });
      become(b.clientUser, b.id);
      if (change === "archive")
        await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${b.client}`;
      if (change === "revoke membership")
        await sql`DELETE FROM org_memberships WHERE user_id = ${b.clientUser} AND org_id = ${b.id}`;
      if (change === "revoke access")
        await sql`UPDATE clients SET status = 'revoked' WHERE id = ${b.client}`;
      if (change === "unlink")
        await sql`UPDATE clients SET user_id = NULL WHERE id = ${b.client}`;
      try {
        const threadId = thread!.id;
        for (const call of [
          () => rpc.listThreads({}),
          () => rpc.getThread({ threadId }),
          () => rpc.sendMessage({ threadId, body }),
          () => rpc.markThreadRead({ threadId, messageId: thread!.messageId }),
          () => rpc.createThread(message),
        ])
          await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
      } finally {
        if (change === "revoke membership")
          await sql`INSERT INTO org_memberships (user_id, org_id, role) VALUES (${b.clientUser}, ${b.id}, 'client')`;
        await sql`UPDATE clients SET lifecycle_status = 'active', status = 'active', user_id = ${b.clientUser} WHERE id = ${b.client}`;
      }
    },
  );

  it("rejects forged sender fields and stores the session actor and role", async () => {
    const thread = await rpc.createThread({ ...message, clientId: b.client });
    become(b.clientUser, b.id);
    const reply = { threadId: thread!.id, body };
    const spoof = { ...reply, senderId: b.owner, senderRole: "team" };
    await expect(rpc.sendMessage(spoof)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    const results = await rpc.getThread({ threadId: thread!.id });
    expect(results.items).toHaveLength(1);
    const sent = await rpc.sendMessage(reply);
    expect(
      (await rpc.getThread({ threadId: thread!.id })).items[0],
    ).toMatchObject({
      id: sent.id,
      senderRole: "client",
      isMine: true,
      body,
    });
    const [stored] =
      await sql`SELECT sender_id FROM messages WHERE id = ${sent.id}`;
    expect(stored?.sender_id).toBe(b.clientUser);
  });

  it("tracks unread counts per user and marks only the displayed messages read", async () => {
    const thread = (await rpc.createThread({
      ...message,
      clientId: b.client,
    }))!;
    become(b.clientUser, b.id);
    expect((await rpc.listThreads({})).items[0]?.unreadCount).toBe(1);
    const clientReply = await rpc.sendMessage({ threadId: thread.id, body });
    become(b.owner, b.id);
    expect((await rpc.listThreads({})).items[0]?.unreadCount).toBe(1);
    const latest = await rpc.sendMessage({
      threadId: thread.id,
      body: "A second update",
    });
    become(b.clientUser, b.id);
    await rpc.markThreadRead({
      threadId: thread.id,
      messageId: thread.messageId,
    });
    expect(
      (await rpc.listThreads({ unreadOnly: true })).items[0]?.unreadCount,
    ).toBe(1);
    await rpc.markThreadRead({ threadId: thread.id, messageId: latest.id });
    await rpc.markThreadRead({
      threadId: thread.id,
      messageId: thread.messageId,
    });
    expect((await rpc.listThreads({ unreadOnly: true })).items).toEqual([]);
    become(b.owner, b.id);
    await rpc.markThreadRead({
      threadId: thread.id,
      messageId: clientReply.id,
    });
    expect((await rpc.listThreads({})).items[0]?.unreadCount).toBe(0);
    become(b.admin, b.id);
    expect((await rpc.listThreads({})).items[0]?.unreadCount).toBe(3);
  });

  it("paginates threads and messages and moves a thread up after a reply", async () => {
    const first = (await rpc.createThread({ ...message, clientId: b.client }))!;
    const second = await rpc.createThread({
      ...message,
      subject: "Invoice question",
      clientId: b.client,
    });
    const page = await rpc.listThreads({ limit: 1 });
    expect(page.items.map((item) => item.id)).toEqual([second.id]);
    expect(
      (await rpc.listThreads({ limit: 1, cursor: page.nextCursor! })).items.map(
        (item) => item.id,
      ),
    ).toEqual([first.id]);
    const reply = await rpc.sendMessage({
      threadId: first.id,
      body: "Updated text",
    });
    expect((await rpc.listThreads({})).items.map((item) => item.id)).toEqual([
      first.id,
      second.id,
    ]);
    expect(
      (await rpc.listThreads({ search: "invoice" })).items.map(
        (item) => item.id,
      ),
    ).toEqual([second.id]);
    const newest = await rpc.getThread({ threadId: first.id, limit: 1 });
    expect(newest.items.map((item) => item.id)).toEqual([reply.id]);
    expect(
      (
        await rpc.getThread({
          threadId: first.id,
          limit: 1,
          cursor: newest.nextCursor!,
        })
      ).items.map((item) => item.id),
    ).toEqual([first.messageId]);
  });

  it("rejects a request from an inbox left open under a different workspace or identity", async () => {
    const workspace = { orgId: b.id, userId: b.owner, role: "owner" };
    const thread = await rpc.createThread({ ...message, clientId: b.client });
    become(a.owner, a.id);
    await expect(rpc.listThreads({ workspace })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    become(b.clientUser, b.id);
    await expect(
      rpc.getThread({ workspace, threadId: thread.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      rpc.createThread({ ...message, workspace }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await rpc.listThreads({})).items).toHaveLength(1);
  });

  it("accepts the browser's forward pagination input on all inbox queries", async () => {
    const thread = await rpc.createThread({ ...message, clientId: b.client });
    const pagination = { direction: "forward" } as const;
    expect(
      (await rpc.listThreads(pagination)).items.map(({ id }) => id),
    ).toEqual([thread.id]);
    expect(
      (await rpc.getThread({ ...pagination, threadId: thread.id })).items,
    ).toHaveLength(1);
    expect(
      (await rpc.composeOptions({ ...pagination, kind: "clients" })).items.map(
        ({ id }) => id,
      ),
    ).toContain(b.client);
  });

  it("rejects rate-limited replies before writing or enqueueing", async () => {
    const thread = (await rpc.createThread({
      ...message,
      clientId: b.client,
    }))!;
    const before = integrations.send.mock.calls.length;
    vi.spyOn(mutationRateLimiter!, "limit").mockResolvedValueOnce({
      success: false,
    } as Awaited<ReturnType<NonNullable<typeof mutationRateLimiter>["limit"]>>);
    await expect(
      rpc.sendMessage({ threadId: thread.id, body }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect((await rpc.getThread({ threadId: thread.id })).items).toHaveLength(
      1,
    );
    expect(integrations.send.mock.calls).toHaveLength(before);
  });

  it.each(["rejection", "timeout"] as const)(
    "does not write or enqueue when the configured limiter reports %s",
    async (failure) => {
      const thread = await rpc.createThread({ ...message, clientId: b.client });
      const before = integrations.send.mock.calls.length;
      const limiter = vi.spyOn(mutationRateLimiter, "limit");
      if (failure === "rejection")
        limiter.mockRejectedValueOnce(new Error("Unreachable"));
      else
        limiter.mockResolvedValueOnce({
          success: true,
          reason: "timeout",
          limit: 30,
          remaining: 0,
          reset: 0,
          pending: Promise.resolve(),
        });

      await expect(
        rpc.sendMessage({ threadId: thread.id, body }),
      ).rejects.toMatchObject({
        code: "SERVICE_UNAVAILABLE",
      });
      expect(
        (await rpc.getThread({ threadId: thread.id })).items.map(
          ({ id }) => id,
        ),
      ).toEqual([thread.messageId]);
      expect(integrations.send.mock.calls).toHaveLength(before);
    },
  );

  it("enforces and resets a per-user quota without an Upstash configuration", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
    const clock = vi.spyOn(Date, "now").mockReturnValue(600_000);
    const thread = await rpc.createThread({ ...message, clientId: b.client });
    const read = { threadId: thread.id, messageId: thread.messageId };
    for (let i = 0; i < 29; i++) await rpc.markThreadRead(read);

    await expect(
      rpc.sendMessage({ threadId: thread.id, body }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect((await rpc.getThread({ threadId: thread.id })).items).toHaveLength(
      1,
    );
    expect(integrations.send).toHaveBeenCalledTimes(1);

    become(b.clientUser, b.id);
    await expect(rpc.markThreadRead(read)).resolves.toEqual({ ok: true });
    clock.mockReturnValue(660_000);
    become(b.owner, b.id);
    await expect(
      rpc.sendMessage({ threadId: thread.id, body }),
    ).resolves.toHaveProperty("id");
  });

  it("dispatches a generic notification to the opposite audience with the right workspace link", async () => {
    const thread = (await rpc.createThread({
      ...message,
      clientId: b.client,
    }))!;
    const delivery = (recipientUserId: string, path: string) => ({
      name: "notifications/dispatch",
      data: expect.objectContaining({
        orgId: b.id,
        recipientUserId,
        type: "message.received",
        actionUrl: `/switch-org/open?${new URLSearchParams({ orgId: b.id, next: `${path}?thread=${thread.id}` })}`,
      }),
    });
    expect(integrations.send).toHaveBeenCalledExactlyOnceWith(
      delivery(b.clientUser, "/portal/messages"),
    );
    become(b.clientUser, b.id);
    integrations.send.mockClear();
    await rpc.sendMessage({ threadId: thread.id, body });
    expect(integrations.send).toHaveBeenCalledWith(
      delivery(b.owner, "/messages"),
    );
    expect(
      integrations.send.mock.calls.every(
        ([event]) => event.data.recipientUserId !== b.clientUser,
      ),
    ).toBe(true);
    expect(JSON.stringify(integrations.send.mock.calls)).not.toContain(body);
  });
});
