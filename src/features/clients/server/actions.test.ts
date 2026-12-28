import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptInviteSignInAction,
  acceptInviteSignUpAction,
  inviteClientAction,
  resendInviteAction,
  revokeInviteAction,
} from "./actions";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  pool: vi.fn(),
  withRLS: vi.fn(),
  getSessionContext: vi.fn(),
  sendClientInviteEmail: vi.fn(),
  sendEmail: vi.fn(),
  withSystemRLS: vi.fn(),
  createUser: vi.fn(),
  updateUserById: vi.fn(),
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  setActiveOrg: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ "x-forwarded-for": "192.0.2.99, 192.0.2.1" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/db/pool", () => ({ pool: mocks.pool }));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: mocks.withRLS,
  withSystemRLS: mocks.withSystemRLS,
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionContext: mocks.getSessionContext,
}));
vi.mock("@/emails/send", () => ({
  sendClientInviteEmail: mocks.sendClientInviteEmail,
}));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send: mocks.sendEmail } }),
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg: mocks.setActiveOrg }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn();
    limit = mocks.limit;
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        createUser: mocks.createUser,
        updateUserById: mocks.updateUserById,
      },
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signUp: mocks.signUp,
      signInWithPassword: mocks.signInWithPassword,
    },
  }),
}));

const reservation = {
  id: "invite",
  orgId: "organization",
  clientId: "client",
  email: "client@example.com",
  reservationVersion: "710",
};

function inviteForm() {
  const form = new FormData();
  form.set("token", "invite-token");
  form.set("email", reservation.email);
  form.set("name", "Example Client");
  form.set("password", "example-password");
  form.set("confirmPassword", "example-password");
  return form;
}

const user = {
  id: "user",
  email: reservation.email,
  email_confirmed_at: "2026-12-25T00:00:00Z",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "");
  vi.stubEnv("TRUST_PROXY_X_FORWARDED_FOR", "true");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  mocks.limit.mockResolvedValue({ success: true });
  mocks.redirect.mockImplementation(() => {
    throw new Error("NEXT_REDIRECT");
  });
});

afterEach(() => vi.unstubAllEnvs());

function configureRedis() {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
}

describe.each([
  ["signup", acceptInviteSignUpAction],
  ["signin", acceptInviteSignInAction],
] as const)("invitation %s attempt limits", (_flow, accept) => {
  it("stops a throttled email and IP before charging the email-wide quota", async () => {
    configureRedis();
    mocks.limit.mockResolvedValueOnce({ success: false });

    expect((await accept({}, inviteForm())).error).toMatch(
      /too many attempts/i,
    );
    expect(mocks.limit.mock.calls).toEqual([
      ["invite:client@example.com:192.0.2.1"],
    ]);
    expect(mocks.pool).not.toHaveBeenCalled();
  });

  it("enforces the email-wide ceiling before reserving the invitation", async () => {
    configureRedis();
    mocks.limit.mockResolvedValueOnce({ success: true });
    mocks.limit.mockResolvedValueOnce({ success: false });
    mocks.pool.mockResolvedValue([]);

    expect((await accept({}, inviteForm())).error).toMatch(
      /too many attempts/i,
    );
    expect(mocks.limit.mock.calls).toEqual([
      ["invite:client@example.com:192.0.2.1"],
      ["client@example.com"],
    ]);
    expect(mocks.pool).not.toHaveBeenCalled();
  });

  it("uses the shared unknown bucket when no trusted proxy is configured", async () => {
    configureRedis();
    vi.stubEnv("TRUST_PROXY_X_FORWARDED_FOR", "");
    mocks.limit.mockResolvedValueOnce({ success: false });

    expect((await accept({}, inviteForm())).error).toMatch(
      /too many attempts/i,
    );
    expect(mocks.limit).toHaveBeenCalledWith(
      "invite:client@example.com:unknown",
    );
    expect(mocks.pool).not.toHaveBeenCalled();
  });
});

describe.each([
  ["signup", acceptInviteSignUpAction],
  ["signin", acceptInviteSignInAction],
] as const)("invitation %s quota outages", (_flow, accept) => {
  it.each(["timeout", "exception", "missing production Redis"])(
    "returns recoverable form state without side effects for %s",
    async (failure) => {
      if (failure === "missing production Redis") {
        vi.stubEnv("NODE_ENV", "production");
      } else {
        vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
        vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
        if (failure === "timeout") {
          mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
        } else {
          mocks.limit.mockRejectedValue(new Error("Internal Redis detail"));
        }
      }

      await expect(accept({}, inviteForm())).resolves.toEqual({
        error: "Service temporarily unavailable. Please try again shortly.",
      });
      expect(mocks.pool).not.toHaveBeenCalled();
      expect(mocks.withRLS).not.toHaveBeenCalled();
      expect(mocks.withSystemRLS).not.toHaveBeenCalled();
      expect(mocks.signUp).not.toHaveBeenCalled();
      expect(mocks.signInWithPassword).not.toHaveBeenCalled();
      expect(mocks.createUser).not.toHaveBeenCalled();
      expect(mocks.updateUserById).not.toHaveBeenCalled();
      expect(mocks.setActiveOrg).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );
});

describe("client invitation delivery", () => {
  const pendingInviteId = "10000000-0000-4000-8000-000000000001";
  const findPendingInvite = vi.fn();
  const input = {
    companyName: "Submitted Company",
    contactName: "Submitted Contact",
    email: reservation.email,
  };
  const existingClient = {
    id: reservation.clientId,
    companyName: "Saved Company",
    contactName: "Saved Contact",
  };

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.com");
    findPendingInvite.mockResolvedValue(undefined);
    const insertValues = vi.fn().mockResolvedValue(undefined);

    mocks.getSessionContext.mockResolvedValue({
      orgId: reservation.orgId,
      userId: user.id,
      role: "owner",
    });
    mocks.withRLS.mockImplementation((_context, run) =>
      run({
        query: {
          organizations: {
            findFirst: vi.fn().mockResolvedValue({ name: "Agency" }),
          },
          clients: { findFirst: vi.fn().mockResolvedValue(existingClient) },
          invitations: { findFirst: findPendingInvite },
        },
        insert: () => ({ values: insertValues }),
      }),
    );
  });

  it("warns when a permanently bounced invitation is suppressed before sending", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const sender =
      await vi.importActual<typeof import("@/emails/send")>("@/emails/send");
    mocks.sendClientInviteEmail.mockImplementation(
      sender.sendClientInviteEmail,
    );
    mocks.pool.mockResolvedValueOnce([{ "?column?": 1 }]);

    expect(await inviteClientAction(input)).toEqual({
      delivery: "suppressed_bounce",
      warning: expect.stringMatching(
        /previously bounced.*separate client record/i,
      ),
    });
    expect(mocks.pool.mock.calls[0]?.[0].join("?")).toContain("bounced_emails");
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("stops creating or emailing invitations when the actor is throttled", async () => {
    configureRedis();
    mocks.limit.mockResolvedValueOnce({ success: false });
    mocks.sendClientInviteEmail.mockResolvedValue("sent");

    expect(await inviteClientAction(input)).toEqual({
      error: "Too many attempts. Please try again later.",
    });
    expect(mocks.limit).toHaveBeenCalledWith(user.id);
    expect(mocks.withRLS).not.toHaveBeenCalled();
    expect(mocks.sendClientInviteEmail).not.toHaveBeenCalled();
  });

  it("uses the saved company and contact names for an existing client", async () => {
    mocks.sendClientInviteEmail.mockResolvedValue("sent");

    expect(await inviteClientAction(input)).toEqual({ delivery: "sent" });
    expect(mocks.sendClientInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        companyName: existingClient.companyName,
        contactName: existingClient.contactName,
        to: input.email,
      }),
    );
  });

  it("reports the invitation as saved without an email when the app URL is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

    expect(await inviteClientAction(input)).toEqual({
      delivery: "not_sent",
      warning: expect.stringContaining("Invitation saved"),
    });
    expect(mocks.sendClientInviteEmail).not.toHaveBeenCalled();
  });

  it("offers an explicit resend for the matching pending invitation", async () => {
    findPendingInvite.mockResolvedValue({ id: pendingInviteId });

    expect(await inviteClientAction(input)).toEqual({
      error: "A pending invitation already exists for this client.",
      pendingInviteId,
    });
    expect(mocks.sendClientInviteEmail).not.toHaveBeenCalled();
  });

  function mockResendUpdate({ updated = true, admin = true } = {}) {
    const findFirst = vi.fn().mockResolvedValue({
      status: "pending",
      email: input.email,
      tokenHash: "previous-hash",
      client: {
        ...existingClient,
        email: input.email,
        orgId: reservation.orgId,
      },
    });
    mocks.withSystemRLS.mockImplementation((run) =>
      run({
        select: () => ({
          from: () => ({
            where: () => ({
              for: vi
                .fn()
                .mockResolvedValue(admin ? [{ userId: user.id }] : []),
            }),
          }),
        }),
        query: { invitations: { findFirst } },
        update: () => ({
          set: () => ({
            where: () => ({
              returning: vi
                .fn()
                .mockResolvedValue(updated ? [{ id: pendingInviteId }] : []),
            }),
          }),
        }),
      }),
    );
    return findFirst;
  }

  it("reports suppression when resending a pending invitation", async () => {
    mockResendUpdate();
    mocks.sendClientInviteEmail.mockResolvedValue("suppressed_bounce");

    expect(await resendInviteAction(pendingInviteId)).toEqual({
      delivery: "suppressed_bounce",
      warning: expect.stringContaining("separate client record"),
    });
    expect(mocks.sendClientInviteEmail).toHaveBeenCalledOnce();
  });

  it("does not send a replacement link when the invitation changed", async () => {
    mockResendUpdate({ updated: false });
    expect(await resendInviteAction(pendingInviteId)).toEqual({
      error: "The invitation changed. Try again.",
    });
    expect(mocks.sendClientInviteEmail).not.toHaveBeenCalled();
  });

  it("requires live admin membership before looking up the invitation", async () => {
    const findInvite = mockResendUpdate({ admin: false });
    expect(await resendInviteAction(pendingInviteId)).toEqual({
      error: "Only admins can resend invitations.",
    });
    expect(findInvite).not.toHaveBeenCalled();
    expect(mocks.sendClientInviteEmail).not.toHaveBeenCalled();
  });
});

describe("client invitation revocation", () => {
  beforeEach(() => {
    mocks.getSessionContext.mockResolvedValue({
      orgId: reservation.orgId,
      userId: user.id,
      role: "owner",
    });
  });

  it("rejects a malformed UUID before starting a database transaction", async () => {
    expect(await revokeInviteAction("malformed")).toEqual({
      error: "Invitation not found.",
    });
    expect(mocks.withRLS).not.toHaveBeenCalled();
  });

  it("leaves an invitation accepted concurrently untouched", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const row = { id, orgId: reservation.orgId, status: "accepted" };
    const where = vi.fn((predicate) => {
      const query = new PgDialect().sqlToQuery(predicate);
      const isPendingOnly =
        query.sql.includes('"invitations"."status" =') &&
        query.params.includes("pending");
      if (!isPendingOnly) row.status = "revoked";
      return { returning: async () => (isPendingOnly ? [] : [{ id }]) };
    });
    mocks.withRLS.mockImplementation((_context, run) =>
      run({
        query: {
          invitations: {
            findFirst: async () => ({ id, status: "pending" }),
          },
        },
        update: () => ({ set: () => ({ where }) }),
      }),
    );

    expect(await revokeInviteAction(id)).toEqual({
      error: "Only pending invitations can be revoked.",
    });
    expect(row.status).toBe("accepted");
    const { sql, params } = new PgDialect().sqlToQuery(where.mock.calls[0]![0]);
    expect(sql).toContain('"invitations"."id" =');
    expect(sql).toContain('"invitations"."org_id" =');
    expect(params).toEqual([row.id, row.orgId, "pending"]);
  });
});

function signUp() {
  return acceptInviteSignUpAction({}, inviteForm());
}

function expectRelease(callIndex: number) {
  const [rollback, ...parameters] = mocks.pool.mock.calls[callIndex]!;
  expect(rollback.join("?")).toMatch(
    /SET status = 'pending'[\s\S]+org_id = \?[\s\S]+xmin::text = \?[\s\S]+status = 'in_use'/,
  );
  expect(parameters).toEqual([
    reservation.id,
    reservation.orgId,
    reservation.reservationVersion,
  ]);
}

describe("client invitation signup", () => {
  it("returns a safe sign-in error and releases the reservation on provider failure", async () => {
    mocks.pool.mockResolvedValueOnce([reservation]).mockResolvedValueOnce([]);
    const providerError = {
      code: "unexpected_failure",
      message: "Auth service connection detail",
    };
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: providerError,
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await acceptInviteSignInAction({}, inviteForm())).toEqual({
        error: "Failed to sign in. Please try again.",
      });
      expect(log).toHaveBeenCalledWith(expect.any(String), providerError);
      expectRelease(1);
    } finally {
      log.mockRestore();
    }
  });

  it("preserves an existing password and releases only this reservation after failed sign-in", async () => {
    mocks.pool.mockResolvedValueOnce([reservation]).mockResolvedValueOnce([]);
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });

    const result = await acceptInviteSignInAction({}, inviteForm());
    expect(result.error).toContain("Sign In");
    expect(result.error).toContain("/forgot-password");
    expect(mocks.signInWithPassword).toHaveBeenCalledOnce();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expect(mocks.pool).toHaveBeenCalledTimes(2);
    expectRelease(1);
  });

  it("rejects invitations with no matching client, tenant, or email before any auth call", async () => {
    mocks.pool.mockResolvedValueOnce([]);

    expect((await signUp()).error).toMatch(/invalid or expired invitation/i);
    const [sql, , email] = mocks.pool.mock.calls[0]!;
    expect(sql.join("?")).toContain("client.id = invitation.client_id");
    expect(sql.join("?")).toContain("client.org_id = invitation.org_id");
    expect(sql.join("?")).toContain(
      "lower(client.email) = lower(invitation.email)",
    );
    expect(sql.join("?")).toContain("lower(invitation.email) = lower(?)");
    expect(email).toBe(reservation.email);
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.signUp).not.toHaveBeenCalled();
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it("completes an authorized signup with a scoped client link and redirects to the portal", async () => {
    mocks.pool
      .mockResolvedValueOnce([reservation])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "user" }]);
    mocks.signUp.mockResolvedValue({
      data: { session: { user } },
      error: null,
    });
    const returning = vi.fn().mockResolvedValue([{ id: "matched" }]);
    const where = vi.fn().mockReturnValue({ returning });
    const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn().mockReturnValue({ onConflictDoNothing });
    mocks.withSystemRLS.mockImplementation((run) =>
      run({
        update: () => ({ set: () => ({ where }) }),
        insert: () => ({ values }),
      }),
    );

    await expect(signUp()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: reservation.email,
      password: "example-password",
      options: { data: { name: "Example Client" } },
    });
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.pool).toHaveBeenCalledTimes(3);

    const dialect = new PgDialect();
    const claim = dialect.sqlToQuery(where.mock.calls[0]![0]);
    expect(claim.sql).toContain('"invitations".xmin::text');
    expect(claim.params).toContain(reservation.reservationVersion);
    const link = dialect.sqlToQuery(where.mock.calls[1]![0]);
    expect(link.sql).toContain('lower("clients"."email") = lower(');
    expect(link.params).toContain(reservation.email);
    expect(values).toHaveBeenCalledWith({
      userId: "user",
      orgId: reservation.orgId,
      role: "client",
    });
    expect(mocks.setActiveOrg).toHaveBeenCalledWith(reservation.orgId);
    expect(mocks.redirect).toHaveBeenCalledWith("/portal");
  });
  it("releases an unconfirmed signup and asks the user to confirm their email", async () => {
    mocks.pool.mockResolvedValueOnce([reservation]).mockResolvedValueOnce([]);
    mocks.signUp.mockResolvedValue({
      data: { user: { ...user, email_confirmed_at: undefined }, session: null },
      error: null,
    });

    expect((await signUp()).error).toMatch(/confirm your email.*Sign In tab/i);
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expectRelease(1);
  });

  it("releases the invitation when the post-reservation profile lookup throws", async () => {
    mocks.pool
      .mockResolvedValueOnce([reservation])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("Profile lookup failed"))
      .mockResolvedValueOnce([]);
    mocks.signUp.mockResolvedValue({
      data: { session: { user } },
      error: null,
    });

    expect((await signUp()).error).toMatch(
      /failed to complete invitation acceptance/i,
    );
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expectRelease(3);
  });

  it("does not link membership for an unconfirmed sign-in", async () => {
    mocks.pool.mockResolvedValueOnce([reservation]).mockResolvedValueOnce([]);
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { ...user, email_confirmed_at: undefined } },
      error: null,
    });

    const result = await acceptInviteSignInAction({}, inviteForm());
    expect(result.error).toMatch(/confirm your email.*Sign In tab/i);
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expectRelease(1);
  });
});
