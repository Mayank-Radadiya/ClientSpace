import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";
import {
  installStorageLock,
  isolationPool,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../tests/isolation/database";
import {
  a,
  emailFor,
  seedIsolationFixtures,
} from "../../tests/isolation/fixtures";

const [, , appPort, authPort] = process.argv;
const appOrigin = `http://127.0.0.1:${appPort}`;
const authOrigin = `http://127.0.0.1:${authPort}`;
const brand = "Northwind Creative Studio and Production Partners";
const user = {
  id: a.clientUser,
  email: emailFor(a.clientUser),
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const expires = Math.floor(Date.now() / 1000) + 3600;
const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const token = [
  encode({ alg: "HS256", typ: "JWT" }),
  encode({ sub: user.id, exp: expires, role: user.role }),
  "portal-fixture",
].join(".");
const session = `base64-${encode({
  user,
  access_token: token,
  refresh_token: "portal-fixture",
  expires_at: expires,
  expires_in: 3600,
  token_type: "bearer",
})}`;

function redisResult(command: unknown) {
  const name = Array.isArray(command) ? String(command[0]).toLowerCase() : "";
  switch (name) {
    case "get":
      return { result: null };
    case "setex":
      return { result: "OK" };
    case "eval":
    case "evalsha":
      // The proxy's sliding-window limiter expects remaining and total tokens.
      return { result: [99, 100] };
    default:
      return { error: `Unexpected Redis fixture command: ${name}` };
  }
}

// Bind the fake identity provider to loopback and recognize only the seed user.
const auth = createServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json");
  if (request.method === "GET" && request.url === "/session") {
    response.end(JSON.stringify({ session, orgId: a.id }));
  } else if (request.method === "GET" && request.url === "/auth/v1/user") {
    const valid = request.headers.authorization === `Bearer ${token}`;
    response.statusCode = valid ? 200 : 401;
    response.end(JSON.stringify(valid ? user : { message: "Invalid session" }));
  } else if (request.method === "POST" && request.url?.startsWith("/redis")) {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const command: unknown = JSON.parse(Buffer.concat(chunks).toString());
    const result =
      request.url === "/redis/pipeline" && Array.isArray(command)
        ? command.map(redisResult)
        : redisResult(command);
    response.end(JSON.stringify(result));
  } else {
    response.statusCode = 404;
    response.end(JSON.stringify({ message: "Unknown fixture route" }));
  }
});

let stopping = false;
let app: ReturnType<typeof spawn> | undefined;
function stopApp() {
  stopping = true;
  app?.kill("SIGTERM");
}
process.on("SIGTERM", stopApp);
process.on("SIGINT", stopApp);

try {
  await startIsolationDatabase();
  await installStorageLock();
  const database = await isolationPool.reserve();
  try {
    for (const migration of [
      "phase13-p4-features-rls.sql",
      "phase14-security-polish-rls.sql",
    ]) {
      const sql = await readFile(`supabase/migrations/${migration}`, "utf8");
      await database.unsafe(sql);
    }
  } finally {
    database.release();
  }
  await seedIsolationFixtures();
  await isolationPool`UPDATE organizations SET brand_name = ${brand} WHERE id = ${a.id}`;

  if (!stopping) {
    auth.listen(Number(authPort), "127.0.0.1");
    await once(auth, "listening");
  }
  if (!stopping) {
    const socket = isolationPool.options.path;
    if (!socket) throw new Error("The isolation database has no socket path.");

    // Compile with local Supabase settings while the public suite uses the production build.
    app = spawn(
      "node",
      [
        "node_modules/next/dist/bin/next",
        "dev",
        "-H",
        "127.0.0.1",
        "-p",
        appPort!,
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          DATABASE_URL: "postgres:///postgres",
          PGHOST: dirname(socket),
          PGPORT: String(isolationPool.options.port),
          PGUSER: "isolation",
          NEXT_PUBLIC_APP_URL: appOrigin,
          NEXT_PUBLIC_SUPABASE_URL: authOrigin,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "portal-fixture",
          SUPABASE_SERVICE_ROLE_KEY: "portal-fixture",
          UPSTASH_REDIS_REST_URL: `${authOrigin}/redis`,
          UPSTASH_REDIS_REST_TOKEN: "portal-fixture",
        },
      },
    );
    const [code] = await once(app, "exit");
    if (!stopping) process.exitCode = code ?? 1;
  }
} finally {
  auth.close();
  auth.closeAllConnections();
  await stopIsolationDatabase();
}
