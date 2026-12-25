import type postgres from "postgres";
import { config } from "dotenv";
import { getResetTarget } from "./src/lib/security/reset-guard";

config({ path: ".env.local" });

async function reset() {
  const target = getResetTarget(process.argv.slice(2), process.env);
  const { default: postgres } = await import("postgres");

  // The driver accepts arrays at runtime, although its public options type
  // narrows them to scalars. Arrays preserve IPv6 and bind the checked endpoint.
  const endpoint = {
    host: [target.hostname.replace(/^\[|\]$/g, "")],
    port: [Number(target.port || 5432)],
    max: 1,
  } satisfies Pick<postgres.ParsedOptions, "host" | "port" | "max">;
  const connection = postgres(
    target.href,
    endpoint as unknown as postgres.Options<Record<never, never>>,
  );

  try {
    await connection`
      DO $$ DECLARE
          r RECORD;
      BEGIN
          FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename != 'drizzle_migrations') LOOP
              EXECUTE 'TRUNCATE TABLE ' || quote_ident(r.tablename) || ' CASCADE';
          END LOOP;
      END $$;
    `;
    console.log("Database reset complete.");
  } finally {
    await connection.end();
  }
}

reset().catch((error: unknown) => {
  if (error instanceof Error && error.message.startsWith("Database reset ")) {
    console.error(error.message);
  } else {
    console.error("Database reset failed.");
  }
  process.exitCode = 1;
});
