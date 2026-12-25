import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptInviteSignUpAction } from "./actions";

const mocks = vi.hoisted(() => ({
  pool: vi.fn(),
  withSystemRLS: vi.fn(),
  createUser: vi.fn(),
  updateUserById: vi.fn(),
  signInWithPassword: vi.fn(),
  setActiveOrg: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/db/pool", () => ({ pool: mocks.pool }));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: vi.fn(),
  withSystemRLS: mocks.withSystemRLS,
}));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: vi.fn() }));
vi.mock("@/emails/send", () => ({ sendClientInviteEmail: vi.fn() }));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg: mocks.setActiveOrg }));
vi.mock("@/lib/rateLimit", () => ({ inviteRateLimitRedis: async () => true }));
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
    auth: { signInWithPassword: mocks.signInWithPassword },
  }),
}));

const reservation = {
  id: "invite",
  orgId: "organization",
  clientId: "client",
  email: "client@example.com",
  reservationVersion: "710",
};

function signUp() {
  const form = new FormData();
  form.set("token", "invite-token");
  form.set("email", reservation.email);
  form.set("name", "Example Client");
  form.set("password", "example-password");
  form.set("confirmPassword", "example-password");
  return acceptInviteSignUpAction({}, form);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("client invitation signup", () => {
  it("preserves an existing password and releases only this reservation after failed sign-in", async () => {
    mocks.pool.mockResolvedValueOnce([reservation]).mockResolvedValueOnce([]);
    mocks.createUser.mockResolvedValue({ error: { code: "email_exists" } });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });

    const result = await signUp();
    expect(result.error).toContain("Sign In");
    expect(result.error).toContain("/forgot-password");
    expect(mocks.signInWithPassword).toHaveBeenCalledOnce();
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expect(mocks.pool).toHaveBeenCalledTimes(2);
    const [rollback, ...parameters] = mocks.pool.mock.calls[1]!;
    expect(rollback.join("?")).toMatch(
      /SET status = 'pending'[\s\S]+org_id = \?[\s\S]+xmin::text = \?[\s\S]+status = 'in_use'/,
    );
    expect(parameters).toEqual([
      reservation.id,
      reservation.orgId,
      reservation.reservationVersion,
    ]);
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
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it("completes an authorized signup with a scoped client link and redirects to the portal", async () => {
    mocks.pool
      .mockResolvedValueOnce([reservation])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "user" }]);
    mocks.createUser.mockResolvedValue({ error: null });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: "user", email: reservation.email } },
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

    await signUp();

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
});
