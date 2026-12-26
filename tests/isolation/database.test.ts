import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  a,
  b,
  dualMember,
  seedIsolationFixtures,
  storagePath,
} from "./fixtures";
import {
  hasPostgres18,
  installLegacyStoragePoliciesAndTrigger,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";

const asUser = <T>(id: string, run: (tx: TransactionSql) => Promise<T>) =>
  sql.begin(async (tx) => {
    await tx`SELECT set_config('role', 'authenticated', true),
      set_config('request.jwt.claims', ${JSON.stringify({ sub: id })}, true)`;
    return run(tx);
  });

describe.runIf(hasPostgres18)("project-files policies in PostgreSQL", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
  }, 30_000);
  afterAll(stopIsolationDatabase);

  it("replaces legacy policies and triggers on first and repeated Phase 12 upgrades", async () => {
    await installLegacyStoragePoliciesAndTrigger();
    const uploadPath = (id: string) =>
      `${a.id}/${a.project}/Client Uploads/${id}.pdf`;
    const upload = (id: string) =>
      asUser(id, async (tx) => {
        await tx`INSERT INTO storage.objects (bucket_id, name)
        VALUES ('project-files', ${uploadPath(id)})`;
      });
    const list = (id: string) =>
      asUser(id, async (tx) => tx`SELECT name FROM storage.objects`);
    const completeProject = () =>
      asUser(
        a.member,
        async (tx) => tx`
        UPDATE projects SET status = 'completed' WHERE id = ${a.project} RETURNING status
      `,
      );
    await upload(a.owner);
    await upload(a.clientUser);
    await sql`DELETE FROM storage.objects WHERE name IN (${uploadPath(a.owner)}, ${uploadPath(a.clientUser)})`;
    const mismatchedPath = `${b.id}/${a.project}/mismatched.pdf`;
    await sql`INSERT INTO storage.objects (bucket_id, name)
      VALUES ('project-files', ${mismatchedPath})`;
    await expect(list(a.owner)).resolves.toEqual(
      expect.arrayContaining([
        { name: storagePath(a) },
        { name: mismatchedPath },
      ]),
    );
    const [project] =
      await sql`SELECT status FROM projects WHERE id = ${a.project}`;
    await expect(completeProject()).resolves.toEqual([{ status: "completed" }]);
    await sql`UPDATE projects SET status = ${project!.status} WHERE id = ${a.project}`;

    for (let upgrade = 0; upgrade < 2; upgrade += 1) {
      await installStorageLock();
      await expect(completeProject()).rejects.toMatchObject({
        code: "42501",
        message: "Only owners and admins can complete or archive projects",
      });
      for (const id of [a.owner, a.admin, a.member, a.clientUser]) {
        await expect(upload(id)).rejects.toMatchObject({ code: "42501" });
        await expect(list(id)).resolves.toEqual([{ name: storagePath(a) }]);
      }
      await expect(list(b.owner)).resolves.toEqual([{ name: storagePath(b) }]);
    }

    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE service_role`;
      await tx`INSERT INTO storage.objects (bucket_id, name)
        VALUES ('project-files', ${`${a.id}/${a.project}/signed.pdf`})`;
    });
    expect(
      await sql`SELECT name FROM storage.objects WHERE name LIKE '%/signed.pdf'`,
    ).toHaveLength(1);
  });
  it("enforces project and invoice references even for users in both organizations", async () => {
    await installStorageLock();

    await expect(
      asUser(
        dualMember,
        (tx) => tx`
      INSERT INTO projects (org_id, client_id, name, description, deadline)
      VALUES (${a.id}, ${b.client}, 'Fixture', 'Fixture', '2030-01-01')
    `,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asUser(
        dualMember,
        (tx) => tx`
      UPDATE projects SET client_id = ${b.client} WHERE id = ${a.project}
    `,
      ),
    ).rejects.toMatchObject({ code: "42501" });

    for (const [client, project] of [
      [b.client, a.project],
      [a.client, b.project],
    ]) {
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        INSERT INTO invoices (org_id, client_id, project_id, number, amount_cents)
        VALUES (${a.id}, ${client!}, ${project!}, 200, 500)
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        UPDATE invoices SET client_id = ${client!}, project_id = ${project!} WHERE id = ${a.invoice}
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
    }

    await expect(
      asUser(
        a.owner,
        (tx) => tx`
      UPDATE projects SET client_id = ${a.client} WHERE id = ${a.project} RETURNING id
    `,
      ),
    ).resolves.toEqual([{ id: a.project }]);
    await expect(
      asUser(
        a.owner,
        (tx) => tx`
      INSERT INTO invoices (org_id, client_id, project_id, number, amount_cents)
      VALUES (${a.id}, ${a.client}, NULL, 200, 500) RETURNING client_id
    `,
      ),
    ).resolves.toEqual([{ client_id: a.client }]);
  });

  it("keeps authenticated project, invoice, asset, and client organization IDs immutable", async () => {
    await installStorageLock();
    await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${b.id} AND user_id = ${dualMember}`;
    const denied = { code: "42501", message: "Organization cannot be changed" };
    try {
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
          UPDATE clients SET org_id = ${b.id} WHERE id = ${a.client}
        `,
        ),
      ).rejects.toMatchObject(denied);
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
          UPDATE clients SET org_id = ${a.id} WHERE id = ${a.client} RETURNING org_id
        `,
        ),
      ).resolves.toEqual([{ org_id: a.id }]);
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        UPDATE projects SET org_id = ${b.id}, client_id = ${b.client} WHERE id = ${a.project}
      `,
        ),
      ).rejects.toMatchObject(denied);
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        UPDATE invoices SET org_id = ${b.id}, client_id = ${b.client}, project_id = ${b.project}
        WHERE id = ${a.invoice}
      `,
        ),
      ).rejects.toMatchObject(denied);
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        UPDATE assets SET org_id = ${b.id}, project_id = ${b.project} WHERE id = ${a.asset}
      `,
        ),
      ).rejects.toMatchObject(denied);
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        UPDATE assets SET project_id = ${b.project} WHERE id = ${a.asset}
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asUser(
          dualMember,
          (tx) => tx`
        INSERT INTO assets (org_id, project_id, name, type)
        VALUES (${a.id}, ${b.project}, 'Mismatched fixture', 'application/pdf')
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await sql`UPDATE org_memberships SET role = 'member' WHERE org_id = ${b.id} AND user_id = ${dualMember}`;
    }
  });

  it("rejects client reads through cross-organization legacy links", async () => {
    await installStorageLock();
    // Privileged fixtures simulate links that predate the same-org write policies.
    await sql.begin(async (tx) => {
      await tx`UPDATE projects SET client_id = ${b.client} WHERE id = ${a.project}`;
      await tx`UPDATE invoices SET client_id = ${b.client} WHERE id = ${a.invoice}`;
    });
    try {
      await asUser(b.clientUser, async (tx) => {
        expect(
          await tx`SELECT id FROM projects WHERE id IN (${a.project}, ${b.project})`,
        ).toEqual([{ id: b.project }]);
        expect(
          await tx`SELECT id FROM invoices WHERE id IN (${a.invoice}, ${b.invoice})`,
        ).toEqual([{ id: b.invoice }]);
      });
      await asUser(a.owner, async (tx) => {
        expect(
          await tx`SELECT id FROM projects WHERE id = ${a.project}`,
        ).toEqual([{ id: a.project }]);
        expect(
          await tx`SELECT id FROM invoices WHERE id = ${a.invoice}`,
        ).toEqual([{ id: a.invoice }]);
      });
    } finally {
      await sql.begin(async (tx) => {
        await tx`UPDATE projects SET client_id = ${a.client} WHERE id = ${a.project}`;
        await tx`UPDATE invoices SET client_id = ${a.client} WHERE id = ${a.invoice}`;
      });
    }
  });

  it("reserves transitions into completed or archived projects for owners and admins", async () => {
    await installStorageLock();
    try {
      await expect(
        asUser(
          a.member,
          (tx) => tx`
        UPDATE projects SET status = 'completed' WHERE id = ${a.project}
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asUser(
          a.admin,
          (tx) => tx`
        UPDATE projects SET status = 'completed' WHERE id = ${a.project} RETURNING status
      `,
        ),
      ).resolves.toEqual([{ status: "completed" }]);
      await expect(
        asUser(
          a.member,
          (tx) => tx`
        UPDATE projects SET status = 'completed', description = 'Updated by member'
        WHERE id = ${a.project} RETURNING status, description
      `,
        ),
      ).resolves.toEqual([
        { status: "completed", description: "Updated by member" },
      ]);
      await expect(
        asUser(
          a.member,
          (tx) => tx`
        UPDATE projects SET status = 'archived' WHERE id = ${a.project}
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asUser(
          a.owner,
          (tx) => tx`
        UPDATE projects SET status = 'archived' WHERE id = ${a.project} RETURNING status
      `,
        ),
      ).resolves.toEqual([{ status: "archived" }]);
      await expect(
        asUser(
          a.member,
          (tx) => tx`
        UPDATE projects SET status = 'archived', description = 'Updated after archival'
        WHERE id = ${a.project} RETURNING description
      `,
        ),
      ).resolves.toEqual([{ description: "Updated after archival" }]);
      await expect(
        asUser(
          a.member,
          (tx) => tx`
        INSERT INTO projects (org_id, client_id, status, name, description, deadline)
        VALUES (${a.id}, ${a.client}, 'archived', 'Fixture', 'Fixture', '2030-01-01')
      `,
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await sql`UPDATE projects SET status = 'not_started', description = 'Fixture project' WHERE id = ${a.project}`;
    }
  });

  it("limits direct invoice updates and deletes to owners and admins", async () => {
    await installStorageLock();
    const [fixture] = await asUser(
      a.owner,
      (tx) => tx`
      INSERT INTO invoices (org_id, client_id, number, amount_cents)
      VALUES (${a.id}, ${a.client}, 201, 500) RETURNING id
    `,
    );
    if (!fixture) throw new Error("Missing invoice write fixture");
    const invoiceId = String(fixture.id);
    for (const userId of [a.member, a.clientUser, b.owner]) {
      await expect(
        asUser(
          userId,
          (tx) => tx`
        UPDATE invoices SET notes = 'Unauthorized' WHERE id = ${invoiceId} RETURNING id
      `,
        ),
      ).resolves.toEqual([]);
      await expect(
        asUser(
          userId,
          (tx) => tx`
        DELETE FROM invoices WHERE id = ${invoiceId} RETURNING id
      `,
        ),
      ).resolves.toEqual([]);
    }
    await expect(
      asUser(
        a.admin,
        (tx) => tx`
      UPDATE invoices SET notes = 'Edited by admin' WHERE id = ${invoiceId} RETURNING notes
    `,
      ),
    ).resolves.toEqual([{ notes: "Edited by admin" }]);
    await expect(
      asUser(
        a.owner,
        (tx) => tx`
      DELETE FROM invoices WHERE id = ${invoiceId} RETURNING id
    `,
      ),
    ).resolves.toEqual([{ id: invoiceId }]);
  });

  it("allows invoice line item reads and reserves writes for the parent invoice's admins", async () => {
    await installStorageLock();
    const insert = (userId: string, invoiceId: string) =>
      asUser(
        userId,
        (tx) => tx`
      INSERT INTO invoice_line_items (invoice_id, description, quantity, unit_price_cents)
      VALUES (${invoiceId}, 'Fixture work', 1, 500) RETURNING id
    `,
      );
    const [itemA] = await insert(a.owner, a.invoice);
    const [itemB] = await insert(b.owner, b.invoice);
    if (!itemA || !itemB) throw new Error("Missing line item fixture");

    // The same user is an owner in A and a member in B.
    for (const { userId, invoiceId, id } of [
      { userId: a.member, invoiceId: a.invoice, id: String(itemA.id) },
      { userId: dualMember, invoiceId: b.invoice, id: String(itemB.id) },
    ]) {
      await expect(insert(userId, invoiceId)).rejects.toMatchObject({
        code: "42501",
      });
      await asUser(userId, async (tx) => {
        expect(
          await tx`SELECT id FROM invoice_line_items WHERE id = ${id}`,
        ).toEqual([{ id }]);
        expect(
          await tx`UPDATE invoice_line_items SET quantity = 2 WHERE id = ${id} RETURNING id`,
        ).toEqual([]);
        expect(
          await tx`DELETE FROM invoice_line_items WHERE id = ${id} RETURNING id`,
        ).toEqual([]);
      });
    }

    const id = String(itemA.id);
    await expect(
      asUser(
        a.clientUser,
        (tx) => tx`SELECT id FROM invoice_line_items WHERE id = ${id}`,
      ),
    ).resolves.toEqual([{ id }]);
    await expect(
      asUser(
        dualMember,
        (tx) => tx`
      UPDATE invoice_line_items SET invoice_id = ${b.invoice} WHERE id = ${id}
    `,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await asUser(a.owner, async (tx) => {
      expect(
        await tx`UPDATE invoice_line_items SET description = 'Updated work' WHERE id = ${id} RETURNING description`,
      ).toEqual([{ description: "Updated work" }]);
      expect(
        await tx`DELETE FROM invoice_line_items WHERE id = ${id} RETURNING id`,
      ).toEqual([{ id }]);
    });
    await asUser(b.admin, async (tx) => {
      expect(
        await tx`DELETE FROM invoice_line_items WHERE id = ${String(itemB.id)} RETURNING id`,
      ).toEqual([{ id: itemB.id }]);
    });
  });

  it("preserves client review updates and hides soft-deleted objects until service cleanup", async () => {
    await installStorageLock();
    // Some installations track the deleting actor separately.
    await sql`ALTER TABLE assets ADD COLUMN deleted_by uuid`;

    await expect(
      asUser(
        a.clientUser,
        (tx) => tx`
      UPDATE assets SET approval_status = 'approved' WHERE id = ${a.asset} RETURNING id
    `,
      ),
    ).resolves.toEqual([{ id: a.asset }]);
    await expect(
      asUser(
        a.clientUser,
        (tx) => tx`
      UPDATE assets SET deleted_at = now() WHERE id = ${a.asset}
    `,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asUser(
        a.clientUser,
        (tx) => tx`
      UPDATE assets SET deleted_by = ${a.clientUser} WHERE id = ${a.asset}
    `,
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      asUser(
        a.member,
        (tx) => tx`
      UPDATE assets SET deleted_at = now(), deleted_by = ${a.member} WHERE id = ${a.asset} RETURNING id
    `,
      ),
    ).resolves.toEqual([{ id: a.asset }]);
    await expect(
      asUser(
        a.clientUser,
        (tx) => tx`
      UPDATE assets SET deleted_at = NULL, deleted_by = NULL WHERE id = ${a.asset}
    `,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asUser(
        a.owner,
        (tx) => tx`
      SELECT name FROM storage.objects WHERE name = ${storagePath(a)}
    `,
      ),
    ).resolves.toEqual([]);
    await expect(
      asUser(
        a.owner,
        (tx) => tx`
      DELETE FROM storage.objects WHERE name = ${storagePath(a)} RETURNING name
    `,
      ),
    ).resolves.toEqual([]);
    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE service_role`;
      await expect(
        tx`DELETE FROM storage.objects WHERE name = ${storagePath(a)} RETURNING name`,
      ).resolves.toEqual([{ name: storagePath(a) }]);
    });
  });
});
