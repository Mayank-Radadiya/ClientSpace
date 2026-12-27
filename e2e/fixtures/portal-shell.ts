import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { z } from "zod";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool,
  startIsolationDatabase,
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

const adminUser = { ...user, id: a.admin, email: emailFor(a.admin) };
const adminToken = [
  encode({ alg: "HS256", typ: "JWT" }),
  encode({ sub: adminUser.id, exp: expires, role: adminUser.role }),
  "admin-fixture",
].join(".");
const adminSession = `base64-${encode({
  user: adminUser,
  access_token: adminToken,
  refresh_token: "admin-fixture",
  expires_at: expires,
  expires_in: 3600,
  token_type: "bearer",
})}`;
const paidInvoiceId = "10000000-0000-4000-8000-000000000401";

const redisCommand = z
  .tuple([z.string().min(1)])
  .rest(z.union([z.string(), z.number(), z.boolean(), z.null()]));
const redisPipeline = z.array(redisCommand).min(1);
const outgoingInvite = z.object({
  to: z.union([z.email(), z.tuple([z.email()])]),
  html: z.string(),
  text: z.string(),
});
const receivedInvitations = new Map<
  string,
  { url: string; hasLocalLink: boolean; tokenSaved: boolean }[]
>();

async function readFixtureJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

function redisResult([command]: z.infer<typeof redisCommand>) {
  const name = command.toLowerCase();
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
  } else if (request.method === "GET" && request.url === "/session/admin") {
    response.end(
      JSON.stringify({ session: adminSession, orgId: a.id, paidInvoiceId }),
    );
  } else if (request.method === "GET" && request.url === "/auth/v1/user") {
    const identity =
      request.headers.authorization === `Bearer ${token}`
        ? user
        : request.headers.authorization === `Bearer ${adminToken}`
          ? adminUser
          : null;
    response.statusCode = identity ? 200 : 401;
    response.end(JSON.stringify(identity ?? { message: "Invalid session" }));
  } else if (
    request.method === "GET" &&
    request.url?.startsWith("/invitation-mail?")
  ) {
    const email = new URL(request.url, authOrigin).searchParams.get("email");
    response.end(JSON.stringify(receivedInvitations.get(email ?? "") ?? []));
  } else if (request.method === "POST" && request.url === "/emails") {
    try {
      const { to, html, text } = outgoingInvite.parse(
        await readFixtureJson(request),
      );
      const email = typeof to === "string" ? to : to[0];
      const href = text.match(/https:\/\/\S+\/client\/auth\?token=\w+/)?.[0];
      if (!href) throw new Error("Missing public invite link");
      const rawToken = new URL(href).searchParams.get("token");
      const hash = createHash("sha256")
        .update(rawToken ?? "")
        .digest("hex");
      const [stored] = await isolationPool`
        SELECT EXISTS (
          SELECT 1 FROM invitations WHERE email = ${email}
            AND org_id = ${a.id} AND status = 'pending' AND token_hash = ${hash}
        ) AS saved
      `;
      const messages = receivedInvitations.get(email) ?? [];
      messages.push({
        url: href,
        hasLocalLink: /https?:\/\/(?:localhost|127\.0\.0\.1)\b/.test(
          html + text,
        ),
        tokenSaved: stored?.saved === true,
      });
      receivedInvitations.set(email, messages);
      response.end(JSON.stringify({ id: "invite-fixture" }));
    } catch {
      response.statusCode = 400;
      response.end(
        JSON.stringify({ message: "Invalid invitation fixture request" }),
      );
    }
  } else if (
    request.method === "POST" &&
    (request.url === "/redis" || request.url === "/redis/pipeline")
  ) {
    try {
      const body = await readFixtureJson(request);
      const result =
        request.url === "/redis/pipeline"
          ? redisPipeline.parse(body).map(redisResult)
          : redisResult(redisCommand.parse(body));
      response.end(JSON.stringify(result));
    } catch {
      response.statusCode = 400;
      response.end(JSON.stringify({ error: "Invalid Redis fixture request" }));
    }
  } else {
    response.statusCode = 404;
    response.end(JSON.stringify({ message: "Unknown fixture route" }));
  }
});

const run = promisify(execFile);
const socket = isolationPool.options.path;

async function stopPostgres() {
  if (!hasPostgres18 || !socket) return;
  const directory = dirname(socket);
  const data = join(directory, "db");
  const pidFile = join(data, "postmaster.pid");

  try {
    if (!existsSync(pidFile)) return;
    // Match the server binary the shared isolation setup actually started.
    const pgBin =
      process.env.CLIENTSPACE_TEST_PG_BIN ??
      dirname(
        (await readFile(join(data, "postmaster.opts"), "utf8"))
          .split(' "-D" ')[0]!
          .replace(/^"|"$/g, ""),
      );
    const stop = (mode: "fast" | "immediate") =>
      run(
        join(pgBin, "pg_ctl"),
        ["-D", data, "-m", mode, "-w", "-t", "2", "stop"],
        { timeout: 2500, killSignal: "SIGKILL" },
      );
    try {
      await stop("fast");
    } catch {
      if (existsSync(pidFile)) await stop("immediate");
    }
  } finally {
    try {
      await isolationPool.end({ timeout: 1 });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}

async function stopNext(app: ChildProcess | undefined) {
  if (!app?.pid) return;
  const group = -app.pid;
  const signalGroup = (signal: NodeJS.Signals | 0) => {
    try {
      return process.kill(group, signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
      throw error;
    }
  };
  if (!signalGroup("SIGTERM")) return;
  const deadline = performance.now() + 2000;
  while (signalGroup(0) && performance.now() < deadline) await delay(50);
  if (signalGroup(0)) {
    signalGroup("SIGKILL");
    app.unref();
  }
}

const shutdown = new AbortController();
const interrupted = once(shutdown.signal, "abort").then(() => null);
const requestShutdown = () => shutdown.abort();
process.on("SIGTERM", requestShutdown);
process.on("SIGINT", requestShutdown);
let app: ChildProcess | undefined;

try {
  await startIsolationDatabase();
  await installStorageLock();
  const database = await isolationPool.reserve();
  try {
    for (const migration of [
      "phase13-p4-features-rls.sql",
      "phase14-security-polish-rls.sql",
      "phase15-release-security-hardening.sql",
    ]) {
      const sql = await readFile(`supabase/migrations/${migration}`, "utf8");
      await database.unsafe(sql);
    }
  } finally {
    database.release();
  }
  await seedIsolationFixtures();
  await isolationPool`INSERT INTO invoices (id, org_id, client_id, number, status, amount_cents, currency, paid_at)
    VALUES (${paidInvoiceId}, ${a.id}, ${a.client}, 1002, 'paid', 1200, 'USD', now())`;
  await isolationPool`INSERT INTO invoice_line_items (invoice_id, description, quantity, unit_price_cents)
    VALUES (${paidInvoiceId}, 'Manually paid work', 1, 1200)`;
  await isolationPool`UPDATE organizations SET brand_name = ${brand} WHERE id = ${a.id}`;

  if (!shutdown.signal.aborted) {
    auth.listen(Number(authPort), "127.0.0.1");
    await once(auth, "listening");
  }
  if (!shutdown.signal.aborted) {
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
        // Next forks a server process. Own the entire group for bounded shutdown.
        detached: true,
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
          RESEND_API_KEY: "invite-fixture",
          RESEND_BASE_URL: authOrigin,
        },
      },
    );
    const child = app;
    const exited = new Promise<number | null>((resolve, reject) => {
      child.once("exit", resolve).once("error", reject);
    });
    const code = await Promise.race([exited, interrupted]);
    if (!shutdown.signal.aborted) process.exitCode = code ?? 1;
  }
} finally {
  try {
    await stopNext(app);
  } finally {
    try {
      auth.close();
      auth.closeAllConnections();
    } finally {
      await stopPostgres();
    }
  }
}
