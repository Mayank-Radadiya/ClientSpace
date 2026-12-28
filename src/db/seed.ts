import postgres from "postgres";
import { z } from "zod";
import { seedDemo } from "./seed/demo";

async function main() {
  const connection = z
    .url({ protocol: /^postgres(ql)?$/ })
    .safeParse(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === "production" || !connection.success)
    throw new Error();
  const url = new URL(connection.data);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error();
  }
  // Bind the checked endpoint explicitly, including IPv6 (as in reset.ts).
  const endpoint = {
    host: [url.hostname.replace(/^\[|\]$/g, "")],
    port: [Number(url.port || 5432)],
    max: 1,
    prepare: false,
    connect_timeout: 5,
  } satisfies Pick<
    postgres.ParsedOptions,
    "host" | "port" | "max" | "prepare" | "connect_timeout"
  >;
  const sql = postgres(
    url.href,
    endpoint as unknown as postgres.Options<Record<never, never>>,
  );
  try {
    await seedDemo(sql);
    console.log(
      "Verified the four plan tiers and local clientspace-demo workspace.",
    );
  } finally {
    await sql.end();
  }
}

main().catch(() => {
  console.error(
    "Seed incomplete. Check the local PostgreSQL DATABASE_URL, migrations, permissions and demo record conflicts.",
  );
  process.exitCode = 1;
});
