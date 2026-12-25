import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { a, b, seedIsolationFixtures, storagePath } from "./fixtures";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";

describe.runIf(hasPostgres18)("project-files policies in PostgreSQL", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
  }, 30_000);
  afterAll(stopIsolationDatabase);

  it("closes existing direct insert permissions and preserves reads and service writes", async () => {
    // Simulate an installation that still has both legacy policies.
    await sql.unsafe(`
      CREATE POLICY "Team can upload files" ON storage.objects
        FOR INSERT TO authenticated WITH CHECK (bucket_id = 'project-files');
      CREATE POLICY "Clients can upload to Client Uploads folder" ON storage.objects
        FOR INSERT TO authenticated WITH CHECK (bucket_id = 'project-files');
    `);
    const asUser = <T>(id: string, run: (tx: TransactionSql) => Promise<T>) =>
      sql.begin(async (tx) => {
        await tx`SELECT set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', ${JSON.stringify({ sub: id })}, true)`;
        return run(tx);
      });

    const upload = (id: string) =>
      asUser(id, async (tx) => {
        await tx`INSERT INTO storage.objects (bucket_id, name)
        VALUES ('project-files', ${`${a.id}/${a.project}/Client Uploads/new.pdf`})`;
      });
    await upload(a.owner);
    await sql`DELETE FROM storage.objects WHERE name LIKE '%/new.pdf'`;
    await sql`INSERT INTO storage.objects (bucket_id, name)
      VALUES ('project-files', ${`${b.id}/${a.project}/mismatched.pdf`})`;
    await installStorageLock();
    await installStorageLock();

    for (const id of [a.owner, a.admin, a.member, a.clientUser]) {
      await expect(upload(id)).rejects.toMatchObject({ code: "42501" });
      await expect(
        asUser(id, async (tx) => tx`SELECT name FROM storage.objects`),
      ).resolves.toEqual([{ name: storagePath(a) }]);
    }
    await expect(
      asUser(b.owner, async (tx) => tx`SELECT name FROM storage.objects`),
    ).resolves.toEqual([{ name: storagePath(b) }]);

    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE service_role`;
      await tx`INSERT INTO storage.objects (bucket_id, name)
        VALUES ('project-files', ${`${a.id}/${a.project}/signed.pdf`})`;
    });
    expect(
      await sql`SELECT name FROM storage.objects WHERE name LIKE '%/signed.pdf'`,
    ).toHaveLength(1);
  });
});
