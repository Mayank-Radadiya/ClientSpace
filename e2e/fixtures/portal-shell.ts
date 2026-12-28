import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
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
import {
  demoSecret,
  emptyOrgId,
  newUserId,
  seedDesignDemo,
} from "./design-demo";

const [, , appPort, authPort, mode] = process.argv;
const designDemo = mode === "--design-demo";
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
function fixtureAccount(id: string) {
  const identity = { ...user, id, email: emailFor(id) };
  const token = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ sub: id, exp: expires, role: identity.role }),
    Buffer.from("fixture-signature").toString("base64url"),
  ].join(".");
  const session = `base64-${encode({
    user: identity,
    access_token: token,
    refresh_token: "portal-fixture",
    expires_at: expires,
    expires_in: 3600,
    token_type: "bearer",
  })}`;
  return { identity, token, session };
}

const client = fixtureAccount(a.clientUser);
const admin = fixtureAccount(a.admin);
const owner = fixtureAccount(a.owner);
const newcomer = fixtureAccount(newUserId);
const accounts = designDemo
  ? [client, admin, owner, newcomer]
  : [client, admin];
let demoData: Awaited<ReturnType<typeof seedDesignDemo>> | undefined;
let demoStorage:
  | Awaited<ReturnType<typeof import("./design-storage").makeDesignStorage>>
  | undefined;
let redisOutage = false;
const paidInvoiceId = "10000000-0000-4000-8000-000000000401";
const inngestFixtureKey = "portal-fixture";
const inngestEvents = z.array(z.object({ name: z.string().min(1) })).min(1);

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
    case "set":
    case "setex":
      return { result: "OK" };
    case "zincrby":
      return { result: 1 };
    case "expire":
      return { result: 1 };
    case "eval":
    case "evalsha":
      // The proxy's sliding-window limiter expects remaining and total tokens.
      return { result: [99, 100] };
    default:
      return { error: `Unexpected Redis fixture command: ${name}` };
  }
}

// Bind the fake identity provider to loopback and recognize only fixture users.
const auth = createServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json");
  if (demoStorage?.(request, response)) return;
  if (designDemo && request.url === "/auth/v1/user") {
    response.setHeader("Access-Control-Allow-Origin", appOrigin);
    response.setHeader(
      "Access-Control-Allow-Headers",
      "authorization, apikey, x-client-info, x-supabase-api-version, content-type",
    );
    if (request.method === "OPTIONS") {
      response.statusCode = 204;
      response.end();
      return;
    }
  }
  if (request.method === "GET" && request.url === "/session") {
    response.end(JSON.stringify({ session: client.session, orgId: a.id }));
  } else if (request.method === "GET" && request.url === "/session/admin") {
    response.end(
      JSON.stringify({ session: admin.session, orgId: a.id, paidInvoiceId }),
    );
  } else if (
    designDemo &&
    request.method === "GET" &&
    request.url === "/session/owner"
  ) {
    response.end(JSON.stringify({ session: owner.session, orgId: a.id }));
  } else if (
    designDemo &&
    request.method === "GET" &&
    request.url === "/design-demo"
  ) {
    response.end(
      JSON.stringify({
        ...demoData,
        accounts: {
          owner: { session: owner.session, orgId: a.id },
          empty: { session: owner.session, orgId: emptyOrgId },
          client: { session: client.session, orgId: a.id },
          onboarding: { session: newcomer.session },
        },
      }),
    );
  } else if (
    designDemo &&
    request.method === "POST" &&
    (request.url === "/redis/outage" || request.url === "/redis/recover")
  ) {
    redisOutage = request.url === "/redis/outage";
    response.end(JSON.stringify({ redisOutage }));
  } else if (request.method === "GET" && request.url === "/auth/v1/user") {
    const identity = accounts.find(
      ({ token }) => request.headers.authorization === `Bearer ${token}`,
    )?.identity;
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
    request.url === `/e/${inngestFixtureKey}`
  ) {
    try {
      const events = inngestEvents.parse(await readFixtureJson(request));
      response.end(
        JSON.stringify({ status: 200, ids: events.map(() => randomUUID()) }),
      );
    } catch {
      response.statusCode = 400;
      response.end(JSON.stringify({ status: 400, error: "Invalid event" }));
    }
  } else if (
    request.method === "POST" &&
    (request.url === "/redis" || request.url === "/redis/pipeline")
  ) {
    if (redisOutage) {
      response.statusCode = 503;
      response.end(JSON.stringify({ error: "Fixture Redis unavailable" }));
      return;
    }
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
  if (designDemo) {
    demoData = await seedDesignDemo();
    const { makeDesignStorage } = await import("./design-storage");
    demoStorage = await makeDesignStorage(appOrigin, [
      owner.token,
      client.token,
    ]);
  }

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
          INNGEST_EVENT_KEY: inngestFixtureKey,
          INNGEST_EVENT_API_BASE_URL: authOrigin,
          INNGEST_BASE_URL: authOrigin,
          INNGEST_DEV: authOrigin,
          RESEND_API_KEY: "invite-fixture",
          RESEND_BASE_URL: authOrigin,
          RESEND_WEBHOOK_SECRET: Buffer.from("local-invite-webhook").toString(
            "base64",
          ),
          ...(designDemo && {
            INTERNAL_API_SECRET: demoSecret,
            NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "",
            STRIPE_SECRET_KEY: "",
            GEMINI_API_KEY: "",
            VERCEL_API_TOKEN: "",
          }),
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
