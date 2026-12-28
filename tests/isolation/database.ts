import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  appendFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import postgres from "postgres";
import journal from "../../drizzle/meta/_journal.json";

const configuredBin = process.env.CLIENTSPACE_TEST_PG_BIN;
const candidates = configuredBin
  ? [configuredBin]
  : [
      "/opt/homebrew/opt/postgresql@18/bin",
      "/usr/local/opt/postgresql@18/bin",
      "/usr/lib/postgresql/18/bin",
      ...(process.env.PATH ?? "").split(delimiter).filter(Boolean),
    ];

const bin = candidates.find((dir) => {
  const postgresBinary = join(dir, "postgres");
  return (
    existsSync(join(dir, "initdb")) &&
    existsSync(join(dir, "pg_ctl")) &&
    existsSync(postgresBinary) &&
    /PostgreSQL\) 18\./.test(
      execFileSync(postgresBinary, ["--version"], { encoding: "utf8" }),
    )
  );
});
if (configuredBin && !bin)
  throw new Error(
    "CLIENTSPACE_TEST_PG_BIN must point to PostgreSQL 18 binaries.",
  );

export const hasPostgres18 = Boolean(bin) && process.getuid?.() !== 0;
if (process.env.REQUIRE_ISOLATION_DB === "1" && !hasPostgres18) {
  throw new Error(
    "REQUIRE_ISOLATION_DB=1 requires runnable local PostgreSQL 18 binaries and a non-root user.",
  );
}

const directory = hasPostgres18 ? mkdtempSync("/tmp/clientspace-rls-") : null;
const dataDir = directory && join(directory, "db");
const port = 5432;

export const isolationPool = postgres({
  host: directory ?? "/nonexistent/clientspace-test",
  path: directory
    ? join(directory, `.s.PGSQL.${port}`)
    : "/nonexistent/clientspace-test",
  username: "isolation",
  database: "postgres",
  port,
  ssl: false,
  max: 5,
  connect_timeout: 3,
  prepare: false,
  onnotice: () => {},
});

/** Observe committed rows from a second connection at a synchronous test boundary. */
export function projectExistsOnSeparateConnection(projectId: string) {
  if (!bin || !directory)
    throw new Error("The local isolation database is unavailable.");
  return (
    execFileSync(
      join(bin, "psql"),
      [
        "-X",
        "-At",
        "-h",
        directory,
        "-p",
        String(port),
        "-U",
        "isolation",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        `project_id=${projectId}`,
      ],
      {
        input:
          "SELECT EXISTS (SELECT 1 FROM projects WHERE id = :'project_id');",
        encoding: "utf8",
        timeout: 3000,
      },
    ).trim() === "t"
  );
}

function sqlFile(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

async function applySql(path: string) {
  const connection = await isolationPool.reserve();
  try {
    await connection.unsafe(sqlFile(path));
  } catch (cause) {
    await connection`ROLLBACK`;
    throw new Error(`Failed to load isolation fixture SQL: ${path}`, { cause });
  } finally {
    connection.release();
  }
}

let started = false;

/** Start a private socket-only cluster with the Supabase prerequisites. */
export async function startIsolationCluster() {
  if (!hasPostgres18 || !bin || !dataDir || !directory) {
    throw new Error("The isolation suite needs local PostgreSQL 18 binaries.");
  }
  execFileSync(
    join(bin, "initdb"),
    [
      "-D",
      dataDir,
      "--username=isolation",
      "--auth-local=trust",
      "--auth-host=reject",
      "--no-locale",
      "--encoding=UTF8",
    ],
    { stdio: "pipe" },
  );

  appendFileSync(
    join(dataDir, "postgresql.conf"),
    [
      "",
      "listen_addresses = ''",
      `unix_socket_directories = '${directory}'`,
      `port = ${port}`,
    ].join("\n"),
  );
  execFileSync(
    join(bin, "pg_ctl"),
    ["-D", dataDir, "-l", join(directory, "postgres.log"), "-w", "start"],
    { stdio: "pipe" },
  );
  started = true;

  await isolationPool.unsafe(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid;
    $$;
    CREATE TABLE auth.users (id uuid, email text, raw_user_meta_data jsonb);
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
    CREATE TABLE storage.objects (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
      SELECT (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/'))-1];
    $$;
    GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
    GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated, service_role;
  `);
}

/** Replay journal files in order, optionally staging historical data before an entry. */
export async function startIsolationDatabase({
  releaseHardening = true,
  beforeMigration,
}: {
  releaseHardening?: boolean;
  beforeMigration?: (index: number) => Promise<void>;
} = {}) {
  await startIsolationCluster();
  for (const { idx, tag } of journal.entries) {
    await beforeMigration?.(idx);
    await applySql(`drizzle/${tag}.sql`);
  }
  await installIsolationPolicies(releaseHardening);
}

/** Apply Supabase grants and policies after the application schema exists. */
export async function installIsolationPolicies(releaseHardening = true) {
  await isolationPool.unsafe(`
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
  `);
  await applySql("supabase/rls-policies.sql");
  for (const migration of [
    "phase5-security-hardening.sql",
    "phase7-token-reuse-prevention.sql",
    "phase8-fix-rls-auth-users.sql",
    "phase9-fix-user-insert-policy.sql",
    "phase10-client-portal-rls.sql",
    "phase11-v2-rls-completeness.sql",
  ]) {
    await applySql(`supabase/migrations/${migration}`);
  }
  // Upgrade suites seed historical schemas before installing these explicitly.
  if (releaseHardening) {
    for (const migration of [
      "phase12-lock-project-files-uploads.sql",
      "phase13-p4-features-rls.sql",
      "phase14-security-polish-rls.sql",
      "phase15-release-security-hardening.sql",
      "phase16-security-audit-hardening.sql",
    ])
      await applySql(`supabase/migrations/${migration}`);
  }
}

export async function installStorageLock() {
  await applySql("supabase/migrations/phase12-lock-project-files-uploads.sql");
}

/** Restore the older upload and read policies and a stale project trigger. */
export async function installLegacyStoragePoliciesAndTrigger() {
  await isolationPool.unsafe(`
    DROP POLICY "Project members can read files" ON storage.objects;
    CREATE POLICY "Project members can read files" ON storage.objects
      FOR SELECT USING (
        bucket_id = 'project-files' AND EXISTS (
          SELECT 1 FROM public.projects
          WHERE projects.id::text = (storage.foldername(storage.objects.name))[2]
        )
      );
    CREATE POLICY "Team can upload files" ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'project-files' AND EXISTS (
        SELECT 1 FROM public.org_memberships
        WHERE org_memberships.org_id::text = (storage.foldername(storage.objects.name))[1]
          AND org_memberships.user_id = auth.uid()
          AND org_memberships.role IN ('owner', 'admin', 'member')
      ));
    CREATE POLICY "Clients can upload to Client Uploads folder" ON storage.objects
      FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'project-files'
        AND (storage.foldername(storage.objects.name))[3] = 'Client Uploads'
        AND EXISTS (
          SELECT 1 FROM public.org_memberships
          WHERE org_memberships.org_id::text = (storage.foldername(storage.objects.name))[1]
            AND org_memberships.user_id = auth.uid()
            AND org_memberships.role = 'client'
        )
      );

    -- The stale body guards archiving but permits completing projects.
    CREATE OR REPLACE FUNCTION public.guard_project_terminal_status()
    RETURNS trigger
    LANGUAGE plpgsql SET search_path = ''
    AS $$
    BEGIN
      IF current_user = 'authenticated' AND NEW.status = 'archived'
        AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Legacy archive guard' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END;
    $$;

    DROP TRIGGER guard_project_terminal_status ON public.projects;
    CREATE TRIGGER guard_project_terminal_status BEFORE UPDATE OF name ON public.projects
      FOR EACH ROW EXECUTE FUNCTION public.guard_project_terminal_status();
  `);
}

export async function stopIsolationDatabase() {
  try {
    await isolationPool.end({ timeout: 2 });
  } finally {
    if (directory && dataDir && bin) {
      if (started) {
        execFileSync(
          join(bin, "pg_ctl"),
          ["-D", dataDir, "-m", "fast", "-w", "stop"],
          { stdio: "pipe" },
        );
      }
      rmSync(directory, { recursive: true, force: true });
    }
  }
}
