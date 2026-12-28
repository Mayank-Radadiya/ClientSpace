import { render } from "@react-email/components";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendClientInviteEmail } from "./send";

const { send, pool } = vi.hoisted(() => ({ send: vi.fn(), pool: vi.fn() }));
vi.mock("@/db/pool", () => ({ pool }));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send } }),
}));

const invite = {
  to: "avery@example.test",
  companyName: "Example Agency",
  contactName: "Avery",
  inviterName: "Northwind",
  inviteUrl: "https://portal.example.test/client/auth?token=abc123",
};

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_fixture");
  vi.stubEnv("INVITE_FROM_EMAIL", "invites@example.test");
  vi.stubEnv("DEFAULT_FROM_EMAIL", "general@example.test");
  pool.mockResolvedValue([]);
  send.mockResolvedValue({ data: { id: "fixture" }, error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("identifies the inviter and includes one matching portal link in each part", async () => {
  await expect(sendClientInviteEmail(invite)).resolves.toBe("sent");
  expect(send).toHaveBeenCalledOnce();
  const message = send.mock.calls[0]![0];
  const html = await render(message.react);
  expect(html.match(/href="[^"]*"/g)).toEqual([`href="${invite.inviteUrl}"`]);
  expect(html).not.toMatch(/@font-face|display:\s*none|<img\b/i);
  expect(message.text.match(/https?:\/\/\S+/g)).toEqual([invite.inviteUrl]);
  for (const part of [html, message.text]) {
    expect(part).toContain(invite.inviterName);
    expect(part).toContain(invite.companyName);
    expect(part).toContain("72 hours");
  }
  expect(message.subject).toContain(invite.inviterName);
  expect(message.from).toBe("ClientSpace <invites@example.test>");
});

it("ignores empty sender settings and uses the configured general sender", async () => {
  vi.stubEnv("INVITE_FROM_EMAIL", "  ");
  vi.stubEnv("DEFAULT_FROM_EMAIL", "");
  vi.stubEnv("RESEND_FROM_EMAIL", "Portal <mail@example.test>");
  await sendClientInviteEmail(invite);
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ from: "Portal <mail@example.test>" }),
  );
});

it("keeps the verified organization sender and owner reply address", async () => {
  pool
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      {
        custom_email_verified: true,
        custom_email_domain: "agency.example.test",
        custom_email_from_name: "Northwind",
        owner_id: "owner",
      },
    ])
    .mockResolvedValueOnce([{ email: "owner@example.test" }]);
  await sendClientInviteEmail({ ...invite, orgId: "org" });
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({
      from: "Northwind <hello@agency.example.test>",
      replyTo: "owner@example.test",
    }),
  );
});

it("defers sending when permanent bounce status cannot be checked", async () => {
  pool.mockRejectedValueOnce(new Error("private database details"));
  await expect(sendClientInviteEmail(invite)).rejects.toThrow(
    "Recipient delivery status is temporarily unavailable.",
  );
  expect(send).not.toHaveBeenCalled();
});

it("defers sending when the workspace sender lookup fails", async () => {
  pool
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("private database details"));
  await expect(
    sendClientInviteEmail({ ...invite, orgId: "org" }),
  ).rejects.toThrow("Workspace email settings are temporarily unavailable.");
  expect(send).not.toHaveBeenCalled();
});

it("suppresses known permanent bounces", async () => {
  pool.mockResolvedValueOnce([{ "?column?": 1 }]);
  await expect(sendClientInviteEmail(invite)).resolves.toBe(
    "suppressed_bounce",
  );
  expect(send).not.toHaveBeenCalled();
});
