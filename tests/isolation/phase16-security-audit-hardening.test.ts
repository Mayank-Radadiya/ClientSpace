import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import type { TransactionSql } from "postgres";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { become, integrations, resetRuntime } from "./runtime";
import * as supabase from "@/lib/supabase/server";
import { GET as contractPdf } from "@/app/api/contracts/[contractId]/pdf/route";
import { GET as invoicePdf } from "@/app/api/invoices/[invoiceId]/pdf/route";
import { contractsRouter } from "@/features/contracts/server/router";
import {
  createFileVersion,
  getUploadToken,
} from "@/features/files/server/actions";
import { onboardClientAction } from "@/features/onboarding/server/actions";
import { portalRouter } from "@/features/portal/server/router";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import {
  a,
  b,
  emailFor,
  secondaryProject,
  seedIsolationFixtures,
  storagePath,
} from "./fixtures";
import { uploadInput } from "./inputs";

const ctx = {
  orgId: a.id,
  userId: a.clientUser,
  role: "client",
  availableOrgs: [],
};
const portal = portalRouter.createCaller(ctx);
const denied = { code: "42501" };

function runAs<T>(
  user: string,
  run: (tx: TransactionSql) => Promise<T>,
  org = a.id,
) {
  const role =
    user === "anon" || user === "service_role" ? user : "authenticated";
  return sql.begin(async (tx) => {
    await tx`SELECT set_config('role', ${role}, true),
      set_config('request.jwt.claims', ${JSON.stringify({ role, sub: role === "authenticated" ? user : undefined })}, true),
      set_config('app.current_org_id', ${org}, true)`;
    return run(tx);
  });
}

describe.runIf(hasPostgres18)("Phase 16 security cutover", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
    // Restore permissive grants and policies to exercise populated upgrades.
    await sql.unsafe(`CREATE POLICY "System generates activity logs" ON activity_logs FOR INSERT WITH CHECK (true);
      CREATE POLICY "Team manages clients" ON clients FOR ALL USING (true);
      GRANT INSERT ON activity_logs TO PUBLIC, anon;
      GRANT SELECT ON contracts TO PUBLIC, anon, authenticated;
      GRANT SELECT (signing_token) ON contracts TO PUBLIC, anon, authenticated;`);
    const migration = readFileSync(
      new URL(
        "../../supabase/migrations/phase16-security-audit-hardening.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const connection = await sql.reserve();
    try {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../supabase/migrations/phase8-fix-rls-auth-users.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      await connection.unsafe(migration);
      await connection.unsafe(migration);
    } catch (error) {
      await connection`ROLLBACK`;
      throw error;
    } finally {
      connection.release();
    }
  }, 30000);
  beforeEach(() => {
    resetRuntime();
    become(a.clientUser);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await stopIsolationDatabase();
  });

  it.each([
    ["anon", a.id, a.project, a.owner],
    [a.member, a.id, a.project, a.owner],
    [a.member, b.id, b.project, a.member],
    [a.owner, a.id, b.project, a.owner],
    [a.clientUser, a.id, null, a.clientUser],
  ])(
    "rejects forged activity from %s in %s on %s",
    async (user, org, project, actor) => {
      await expect(
        runAs(
          user!,
          (tx) => tx`
            INSERT INTO activity_logs (org_id,project_id,actor_id,event_type,metadata)
            VALUES (${org},${project},${actor},'file_approved','{}')`,
        ),
      ).rejects.toMatchObject(denied);
    },
  );

  it("keeps service writes and real portal approvals with attribution", async () => {
    expect(
      await sql`SELECT has_table_privilege('anon','activity_logs','INSERT') AS allowed`,
    ).toEqual([{ allowed: false }]);
    await runAs(
      "service_role",
      (tx) =>
        tx`INSERT INTO activity_logs (org_id,actor_id,event_type,metadata) VALUES (${a.id},${a.owner},'email_sent','{}')`,
    );
    await expect(
      portal.bulkApproveForProject({ projectId: a.project }),
    ).resolves.toMatchObject({ approvedIds: [a.asset] });
    expect(
      await sql`SELECT actor_id FROM activity_logs WHERE project_id=${a.project} AND event_type='file_approved'`,
    ).toEqual([{ actor_id: a.clientUser }]);
  });

  for (const [table, column, id] of [
    ["folders", "name", a.uploads],
    ["milestones", "title", a.milestone],
  ] as const) {
    const add = (user: string, org: string, project: string) =>
      runAs(
        user,
        (tx) =>
          table === "folders"
            ? tx`INSERT INTO folders (org_id,project_id,name) VALUES (${org},${project},'Test')`
            : tx`INSERT INTO milestones (org_id,project_id,title,"order") VALUES (${org},${project},'Test',2)`,
        org,
      );
    it(`keeps ${table} read-only for clients`, async () => {
      await expect(add(a.clientUser, a.id, a.project)).rejects.toMatchObject(
        denied,
      );
      await runAs(a.clientUser, async (tx) => {
        expect(await tx`SELECT id FROM ${tx(table)} WHERE id=${id}`).toEqual([
          { id },
        ]);
        expect(
          await tx`UPDATE ${tx(table)} SET ${tx(column)}='bad' WHERE id=${id} RETURNING id`,
        ).toEqual([]);
        expect(
          await tx`DELETE FROM ${tx(table)} WHERE id=${id} RETURNING id`,
        ).toEqual([]);
      });
    });
    it(`binds ${table} writes to the project organization and assignment`, async () => {
      await expect(add(a.owner, b.id, a.project)).rejects.toMatchObject(denied);
      await expect(add(b.member, b.id, secondaryProject)).rejects.toMatchObject(
        denied,
      );
      await expect(
        runAs(
          a.member,
          (tx) => tx`UPDATE ${tx(table)} SET org_id=${b.id} WHERE id=${id}`,
        ),
      ).rejects.toMatchObject(denied);
      expect(
        await runAs(
          a.member,
          (tx) =>
            tx`UPDATE ${tx(table)} SET ${tx(column)}=${tx(column)} WHERE id=${id} RETURNING id`,
        ),
      ).toEqual([{ id }]);
    });
  }

  it("denies direct invitation acceptance and account linking even with matching email", async () => {
    const email = emailFor(a.member);
    const [client] =
      await sql`INSERT INTO clients (org_id,email,company_name) VALUES (${a.id},${email},'Pending') RETURNING id`;
    const id = client!.id;
    await sql`INSERT INTO invitations (org_id,client_id,email,type,token_hash,expires_at) VALUES (${a.id},${id},${email},'client',${randomUUID()},now()+interval '1 day')`;
    await runAs(a.member, async (tx) => {
      expect(
        await tx`UPDATE invitations SET status='accepted',accepted_at=now() WHERE client_id=${id} RETURNING id`,
      ).toEqual([]);
      expect(
        await tx`UPDATE clients SET user_id=${a.member} WHERE id=${id} RETURNING id`,
      ).toEqual([]);
    });
    expect(
      await runAs(
        a.admin,
        (tx) =>
          tx`UPDATE invitations SET status='revoked' WHERE client_id=${id} RETURNING client_id`,
      ),
    ).toEqual([{ client_id: id }]);
  });

  it("lets members read clients but reserves CRUD for administrators", async () => {
    const email = "test@example.invalid";
    const add = (user: string) =>
      runAs(
        user,
        (tx) =>
          tx`INSERT INTO clients(org_id,email,company_name) VALUES (${a.id},${email},'Test') RETURNING id`,
      );
    await expect(add(a.member)).rejects.toMatchObject(denied);
    const id = (await add(a.admin))[0]!.id;
    await runAs(a.member, async (tx) => {
      expect(await tx`SELECT id FROM clients WHERE id=${id}`).toEqual([{ id }]);
      expect(
        await tx`UPDATE clients SET company_name='bad' WHERE id=${id} RETURNING id`,
      ).toEqual([]);
      expect(await tx`DELETE FROM clients WHERE id=${id} RETURNING id`).toEqual(
        [],
      );
    });
    expect(
      await runAs(
        a.owner,
        (tx) => tx`DELETE FROM clients WHERE id=${id} RETURNING id`,
      ),
    ).toEqual([{ id }]);
  });

  it.each([a.member, a.clientUser])(
    "refuses onboarding for %s",
    async (user) => {
      become(user);
      const data = new FormData();
      for (const [key, value] of Object.entries({
        orgId: a.id,
        companyName: "Agency",
        contactName: "Person",
        email: "new@example.test",
      }))
        data.set(key, value);
      await expect(onboardClientAction({}, data)).resolves.toMatchObject({
        error: expect.stringMatching(/access/),
      });
    },
  );

  it("denies archived clients RLS, portal and both document redirects while retaining admin access", async () => {
    await sql`UPDATE clients SET lifecycle_status='archived' WHERE id=${a.client}`;
    try {
      await runAs(a.clientUser, async (tx) => {
        for (const table of [
          "clients",
          "projects",
          "assets",
          "folders",
          "milestones",
          "invoices",
        ])
          expect(
            await tx`SELECT id FROM ${tx(table)} WHERE org_id=${a.id}`,
          ).toEqual([]);
        expect(
          await tx`SELECT public.phase4_is_active_client(${a.id},${a.client}) AS active`,
        ).toEqual([{ active: false }]);
        expect(
          await tx`UPDATE assets SET approval_status='changes_requested' WHERE id=${a.asset} RETURNING id`,
        ).toEqual([]);
      });
      await expect(portal.orgBranding()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      const request = new NextRequest("https://app.example.test/pdf");
      expect(
        (
          await invoicePdf(request, {
            params: Promise.resolve({ invoiceId: a.invoice }),
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await contractPdf(request, {
            params: Promise.resolve({ contractId: a.contract }),
          })
        ).status,
      ).toBe(404);
      expect(integrations.signDownload).not.toHaveBeenCalled();
      expect(
        await runAs(
          a.admin,
          (tx) => tx`SELECT id FROM clients WHERE id=${a.client}`,
        ),
      ).toEqual([{ id: a.client }]);
    } finally {
      await sql`UPDATE clients SET lifecycle_status='active' WHERE id=${a.client}`;
    }
  });

  it("rejects service messages attributed to an archived client", async () => {
    const thread = randomUUID();
    await sql`INSERT INTO message_threads (id,org_id,client_id,subject,created_by) VALUES (${thread},${b.id},${b.client},'Test',${b.owner})`;
    await sql`UPDATE clients SET lifecycle_status='archived' WHERE id=${b.client}`;
    try {
      await expect(
        runAs(
          "service_role",
          (tx) => tx`
            INSERT INTO messages (org_id,thread_id,sender_id,sender_role,body)
            VALUES (${b.id},${thread},${b.clientUser},'client','Denied')`,
        ),
      ).rejects.toMatchObject(denied);
    } finally {
      await sql`UPDATE clients SET lifecycle_status='active' WHERE id=${b.client}`;
    }
  });

  it("does not auto-link a legacy client without a confirmed auth email", async () => {
    await sql`UPDATE clients SET user_id=NULL WHERE id=${a.client}`;
    try {
      await expect(portal.orgBranding()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(
        await sql`SELECT user_id FROM clients WHERE id=${a.client}`,
      ).toEqual([{ user_id: null }]);
    } finally {
      await sql`UPDATE clients SET user_id=${a.clientUser} WHERE id=${a.client}`;
    }
  });

  it("links only the matching verified auth address, never an archived row", async () => {
    const client = await supabase.createClient();
    const user = {
      id: a.clientUser,
      app_metadata: {},
      user_metadata: {},
      aud: "authenticated",
      created_at: new Date().toISOString(),
      email_confirmed_at: new Date().toISOString(),
    };
    const auth = vi.spyOn(client.auth, "getUser");
    const server = vi.spyOn(supabase, "createClient").mockResolvedValue(client);
    await sql`UPDATE clients SET user_id=NULL WHERE id=${a.client}`;
    try {
      auth.mockResolvedValue({
        data: {
          user: {
            ...user,
            email: emailFor(a.clientUser),
            email_confirmed_at: undefined,
          },
        },
        error: null,
      });
      await expect(portal.orgBranding()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      auth.mockResolvedValue({
        data: { user: { ...user, email: "unrelated@example.invalid" } },
        error: null,
      });
      await expect(portal.orgBranding()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      auth.mockResolvedValue({
        data: {
          user: { ...user, email: emailFor(a.clientUser).toUpperCase() },
        },
        error: null,
      });
      await sql`UPDATE clients SET lifecycle_status='archived' WHERE id=${a.client}`;
      await expect(portal.orgBranding()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(
        await sql`SELECT user_id FROM clients WHERE id=${a.client}`,
      ).toEqual([{ user_id: null }]);
      await sql`UPDATE clients SET lifecycle_status='active' WHERE id=${a.client}`;
      await expect(portal.orgBranding()).resolves.toMatchObject({
        name: a.name,
      });
    } finally {
      server.mockRestore();
      auth.mockRestore();
      await sql`UPDATE clients SET lifecycle_status='active',user_id=${a.clientUser} WHERE id=${a.client}`;
    }
  });

  it("requests attachment disposition for SVG previews", async () => {
    await sql`UPDATE assets SET type='image/svg+xml' WHERE id=${a.asset}`;
    await portal.projectAssets({ projectId: a.project });
    expect(integrations.signDownload).toHaveBeenCalledWith(
      storagePath(a),
      300,
      { download: true },
    );
  });

  it("locks down both definer search paths and blocks anonymous organization lookup", async () => {
    await expect(
      runAs("anon", (tx) => tx`SELECT public.get_project_org(${a.project})`),
    ).rejects.toMatchObject(denied);
    expect(
      await runAs(
        a.member,
        (tx) => tx`SELECT public.get_project_org(${a.project}) AS org`,
      ),
    ).toEqual([{ org: a.id }]);
    const rows =
      await sql`SELECT proconfig FROM pg_proc WHERE oid IN ('public.get_project_org(uuid)'::regprocedure,'public.handle_new_user()'::regprocedure)`;
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.proconfig).toContain('search_path=""');
  });

  it("revokes signing token reads even with inherited table grants", async () => {
    for (const user of ["anon", a.member, a.owner])
      await expect(
        runAs(user, (tx) => tx`SELECT signing_token FROM contracts`),
      ).rejects.toMatchObject(denied);
    expect(await runAs(a.member, (tx) => tx`SELECT id FROM contracts`)).toEqual(
      [{ id: a.contract }],
    );
  });

  it("checks the issued digest through service access if the contract was viewed during delivery", async () => {
    become(a.owner);
    const contractId = randomUUID();
    await sql`INSERT INTO contracts (id,org_id,client_id,title,body_html,body_plain_text)
      VALUES (${contractId},${a.id},${a.client},'Race','<p>Terms</p>','Terms')`;
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
    integrations.send.mockImplementationOnce(async () => {
      await sql`UPDATE contracts SET status='viewed', viewed_at=now() WHERE id=${contractId}`;
      return { error: new Error("Ambiguous delivery") };
    });
    await expect(
      contractsRouter.createCaller(ctx).sendToClient({ contractId }),
    ).resolves.toMatchObject({ ok: true, emailDelivered: false });
  });

  it("erases the token on contract void", async () => {
    become(a.owner);
    const id = randomUUID();
    await sql`INSERT INTO contracts (id,org_id,client_id,title,status,signing_token) VALUES (${id},${a.id},${a.client},'Void me','sent','token')`;
    await contractsRouter.createCaller(ctx).voidContract({ contractId: id });
    expect(
      await sql`SELECT signing_token,status FROM contracts WHERE id=${id}`,
    ).toEqual([{ signing_token: null, status: "expired" }]);
  });

  it.each([
    { name: "bad" },
    { current_version_id: null },
    { auto_approve_at: "2030-01-01" },
  ])("blocks direct client metadata edits %j", async (values) => {
    await expect(
      runAs(
        a.clientUser,
        (tx) => tx`UPDATE assets SET ${tx(values)} WHERE id=${a.asset}`,
      ),
    ).rejects.toMatchObject(denied);
  });

  it("allows a client to finalize a newly uploaded version in Client Uploads", async () => {
    const input = { ...uploadInput, folderId: a.uploads };
    const token = await getUploadToken(input);
    expect(token.success).toBe(true);
    await expect(
      createFileVersion({ ...input, storagePath: token.data!.storagePath }),
    ).resolves.toMatchObject({ success: true });
  });
});
