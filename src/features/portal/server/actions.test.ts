import { afterEach, expect, it, vi } from "vitest";
import type { NotificationPayload } from "@/inngest/notifications/server";

const { after, send, register, withRLS, withSystemRLS } = vi.hoisted(() => ({
  after: vi.fn(),
  send: vi.fn(),
  register: vi.fn(),
  withRLS: vi.fn(),
  withSystemRLS: vi.fn(),
}));
vi.mock("next/server", () => ({ after }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ "x-forwarded-for": "192.0.2.99, 192.0.2.1" }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/inngest/client", () => ({
  inngest: { send, createFunction: register },
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionContext: async () => ({
    orgId,
    userId: clientUserId,
    role: "client",
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS, withSystemRLS }));
vi.mock("@/db", () => ({
  db: {
    query: {
      organizations: {
        findFirst: async () => ({ id: orgId, ownerId, slackWebhookUrl }),
      },
      users: { findFirst: async () => ({ id: ownerId, name: "Owner" }) },
      notificationPreferences: { findFirst: async () => preferenceRow },
      orgMemberships: { findFirst: async () => ({ role: "owner" }) },
    },
  },
}));
vi.mock("@/inngest/notifications/server", async (original) => ({
  ...(await original<typeof import("@/inngest/notifications/server")>()),
  resolveNotificationRecipients: async () => [ownerId],
}));

const orgId = "10000000-0000-4000-8000-000000000001";
const projectId = "10000000-0000-4000-8000-000000000002";
const assetId = "10000000-0000-4000-8000-000000000003";
const clientUserId = "10000000-0000-4000-8000-000000000004";
const ownerId = "10000000-0000-4000-8000-000000000005";
const slackWebhookUrl = "https://hooks.slack.com/services/fixture";
const preferenceRow = {
  preferences: {
    "asset.approved": { in_app: false, email: false, slack: true },
  },
};
type RunStep = <T>(name: string, execute: () => Promise<T>) => Promise<T>;
type NotificationHandler = (context: {
  event: { data: NotificationPayload };
  step: { run: RunStep };
}) => Promise<unknown>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  after.mockReset();
  send.mockReset();
});

it.each([true, false])(
  "sends exactly one Slack alert when outbound enqueue acknowledgment is %s",
  async (acknowledged) => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "");
    vi.stubEnv("TRUST_PROXY_X_FORWARDED_FOR", "true");
    const { updateAssetStatusAction } = await import("./actions");
    const { sendSlackAlert } = await import("@/features/webhooks/server/slack");
    await import("@/inngest/functions/notification-dispatch");
    const { buildWebhookEvent } =
      await import("@/features/webhooks/server/events");
    const handler = register.mock.calls.find(
      ([, trigger]) => trigger.event === "notifications/dispatch",
    )?.[2] as NotificationHandler;
    const post = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response("ok"));
    vi.stubGlobal("fetch", post);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let approvalStatus = "pending_review";
    let committed = false;
    const recordActivity = vi.fn();
    const enqueue = Promise.withResolvers<{ ids: string[] }>();
    withRLS.mockImplementation(async (_scope, run) => {
      const result = await run({
        query: {
          clients: {
            findFirst: async () => ({ id: "client", contactName: "Client" }),
          },
          projects: {
            findFirst: async () => ({ id: projectId, name: "Project" }),
          },
          assets: {
            findFirst: async () => ({
              id: assetId,
              name: "File",
              approvalStatus,
            }),
          },
          users: { findFirst: async () => ({ name: "Client" }) },
        },
        transaction: (write: (tx: object) => unknown) =>
          write({
            update: () => ({
              set: (values: { approvalStatus: string }) => ({
                where: () => ({
                  returning: async () => {
                    approvalStatus = values.approvalStatus;
                    return [{ id: assetId }];
                  },
                }),
              }),
            }),
            insert: () => ({ values: recordActivity }),
          }),
      });
      committed = true;
      return result;
    });
    withSystemRLS.mockImplementation((run) =>
      run({
        query: {
          organizations: {
            findFirst: async () => ({ ownerId, slackWebhookUrl }),
          },
          notificationPreferences: { findFirst: async () => preferenceRow },
        },
      }),
    );

    send.mockImplementation(async (work) =>
      Array.isArray(work) ? enqueue.promise : { ids: ["legacy"] },
    );
    expect(
      await updateAssetStatusAction({ assetId, projectId, status: "approved" }),
    ).toEqual({ success: true });
    expect(approvalStatus).toBe("approved");
    expect(committed).toBe(true);
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ ipAddress: "192.0.2.1" }),
      }),
    );
    expect(send).not.toHaveBeenCalled();

    const runAfter = after.mock.calls[0]?.[0] as () => Promise<void>;
    const finishing = runAfter();
    expect(send).toHaveBeenCalledTimes(1);
    if (acknowledged) enqueue.resolve({ ids: ["webhook"] });
    else enqueue.reject(new Error("queue unavailable"));
    await finishing;

    if (acknowledged) {
      await expect(
        sendSlackAlert(
          buildWebhookEvent({
            orgId,
            entityId: assetId,
            type: "file.approved",
            occurredAt: "2026-07-11T12:00:00.123Z",
          }),
        ),
      ).resolves.toBe("sent");
    } else {
      expect(log).toHaveBeenCalledWith("Could not enqueue webhook events");
    }
    const notification = send.mock.calls.find(
      ([event]) => event.name === "notifications/dispatch",
    )?.[0];
    expect(notification?.data.workspaceSlackHandled).toBe(
      acknowledged ? true : undefined,
    );
    await handler({
      event: notification,
      step: { run: async (_name, execute) => execute() },
    });
    expect(post).toHaveBeenCalledTimes(1);
    const body = post.mock.calls[0]?.[1];
    expect(JSON.parse(String(body?.body))).toHaveProperty(
      acknowledged ? "text" : "blocks",
    );
  },
);
