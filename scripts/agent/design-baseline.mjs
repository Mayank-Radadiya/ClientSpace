#!/usr/bin/env node
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { z } from "zod";
import {
  restrictBrowserRequests,
  sameOriginUrl,
  startCaptureProxy,
} from "./capture-network.mjs";

const appPort = 3170;
const authPort = 3171;
const base = `http://127.0.0.1:${appPort}`;
const auth = `http://127.0.0.1:${authPort}`;
const root = resolve(".design-shots");
const output = join(root, "before");
const reportPath = join(output, "report.json");
const replayPath = join(output, "replay-input.json");
const shutdown = new AbortController();
const session = z.object({
  session: z.string().min(1),
  orgId: z.uuid().optional(),
});
const manifest = z.object({
  ids: z.object({
    client: z.uuid(),
    project: z.uuid(),
    reviewProject: z.uuid(),
    asset: z.uuid(),
    invoice: z.uuid(),
    draftInvoice: z.uuid(),
    contract: z.uuid(),
    draftContract: z.uuid(),
    thread: z.uuid(),
  }),
  tokens: z.object({
    invite: z.string(),
    sign: z.string(),
    signed: z.string(),
    share: z.string(),
    lockedShare: z.string(),
    survey: z.string(),
    submittedSurvey: z.string(),
    expiredSurvey: z.string(),
  }),
  accounts: z.object({
    owner: session,
    empty: session,
    client: session,
    onboarding: session,
  }),
});

async function getManifest() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(sameOriginUrl("/design-demo", auth), {
      redirect: "manual",
      signal: shutdown.signal,
    }).catch(() => null);
    if (response && response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new Error("Unexpected redirect from the fixture manifest.");
    }
    if (response?.ok) return manifest.parse(await response.json());
    await delay(500, undefined, { signal: shutdown.signal });
  }
  throw new Error("Start the loopback design fixture on ports 3170 and 3171.");
}

const ownerLists = [
  "/dashboard",
  "/clients",
  "/contacts",
  "/projects",
  "/projects/templates",
  "/invoices",
  "/invoices/create",
  "/invoices/recurring",
  "/time",
  "/contracts",
  "/contracts/templates",
  "/messages",
  "/dashboard/notifications",
  "/notifications",
  "/activity",
  "/digests",
  "/analytics",
  "/analytics/pulse",
  "/reports",
];
const settings = [
  "/settings",
  "/settings/appearance",
  "/settings/billing",
  "/settings/billing/connect/callback",
  "/settings/billing/connect/refresh",
  "/settings/branding",
  "/settings/business",
  "/settings/domain",
  "/settings/notifications",
  "/settings/profile",
  "/settings/webhooks",
  "/switch-org",
  "/switch-org/open",
];

async function prepare() {
  const { ids, tokens, accounts } = await getManifest();
  await mkdir(root, { recursive: true });
  await writeFile(
    join(root, "demo-routes.json"),
    JSON.stringify({ base, ids, tokens }, null, 2),
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    for (const [name, account] of Object.entries(accounts)) {
      const context = await browser.newContext();
      const cookies = [
        { name: "sb-127-auth-token", value: account.session, url: base },
      ];
      if (account.orgId) {
        cookies.push(
          { name: "active_org_id", value: account.orgId, url: base },
          { name: "has_org", value: "true", url: base },
        );
      }
      await context.addCookies(cookies);
      await context.storageState({ path: join(root, `${name}.json`) });
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return { ids, tokens, accounts };
}

async function saveDocuments(ids, owner) {
  const folder = join(output, "documents");
  await mkdir(folder, { recursive: true });
  const result = [];
  for (const [route, name] of [
    [`/api/invoices/${ids.invoice}/pdf`, "invoice.pdf"],
    [`/api/contracts/${ids.contract}/pdf`, "signed-contract.pdf"],
  ]) {
    const entry = { route };
    result.push(entry);
    try {
      const response = await fetch(sameOriginUrl(route, base), {
        redirect: "manual",
        signal: shutdown.signal,
        headers: {
          cookie: `sb-127-auth-token=${owner.session}; active_org_id=${owner.orgId}; has_org=true`,
        },
      });
      entry.status = response.status;
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (response.status !== 302 || !location) {
        throw new Error("Expected a redirect to the local PDF store.");
      }
      const file = await fetch(sameOriginUrl(location, auth), {
        redirect: "error",
        signal: shutdown.signal,
      });
      entry.storageStatus = file.status;
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!file.ok || bytes.subarray(0, 5).toString() !== "%PDF-") {
        throw new Error("Local storage did not return a PDF.");
      }
      await writeFile(join(folder, name), bytes);
      entry.file = name;
    } catch (error) {
      entry.failure = error.message;
    }
  }
  return result;
}

async function verifyWorkspaceSwitch(accounts) {
  const proxy = await startCaptureProxy();
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      proxy: proxy.config,
    });
    const context = await browser.newContext({
      storageState: join(root, "owner.json"),
      serviceWorkers: "block",
    });
    await restrictBrowserRequests(context, base);
    const page = await context.newPage();
    await page.goto(sameOriginUrl("/switch-org", base).href, {
      timeout: 60000,
    });
    await page.getByRole("button", { name: /Fieldwork Studio/ }).click();
    await expect(page).toHaveURL(`${base}/dashboard`, { timeout: 60000 });
    expect(
      (await context.cookies(base)).find(({ name }) => name === "active_org_id")
        ?.value,
    ).toBe(accounts.empty.orgId);
    console.log(
      "Workspace switch passed: Northwind Studio to Fieldwork Studio.",
    );
  } finally {
    await browser?.close();
    await proxy.close();
  }
}

async function writeGallery(reports) {
  await writeFile(reportPath, JSON.stringify(reports, null, 2));
  const indexes = Object.keys(reports).map(
    (key) => `<li><a href="${key}/index.html">${key}</a></li>`,
  );
  await writeFile(
    join(output, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>ClientSpace before</title><h1>ClientSpace before</h1><ul>${indexes.join("")}</ul><p><a href="documents/index.html">Invoice and contract PDFs</a></p><a href="report.json">Capture report</a>`,
  );
}

async function setRedisOutage(outage) {
  const url = sameOriginUrl(outage ? "/redis/outage" : "/redis/recover", auth);
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: shutdown.signal,
  });
  await response.body?.cancel();
  if (!response.ok)
    throw new Error(`Could not set fixture Redis state at ${url.pathname}.`);
}

async function captureBaseline() {
  const supplemental = process.argv.includes("--supplement");
  await mkdir(output, { recursive: true });
  const reports = supplemental
    ? JSON.parse(await readFile(reportPath, "utf8"))
    : {};
  const previous = supplemental
    ? await readFile(replayPath, "utf8").then(JSON.parse, (error) => {
        if (error.code !== "ENOENT") throw error;
        return {};
      })
    : {};
  await writeGallery(reports);
  const { ids, tokens, accounts } = await prepare();
  if (!supplemental) {
    await writeFile(replayPath, JSON.stringify({ ids, tokens }, null, 2));
  }
  const project = `/projects/${ids.project}`;
  const sign = `/sign/${tokens.sign}`;
  const success = `/sign/${tokens.signed}/success`;
  const teamThread = `/messages?thread=${ids.thread}`;
  const clientThread = `/portal/messages?thread=${ids.thread}`;
  const handoff = (next) =>
    `/switch-org/open?${new URLSearchParams({ orgId: accounts.owner.orgId, next })}`;
  const supplementalGroups = [
    [
      "public-extra",
      [
        "/",
        "/verify?type=signup&email=morgan%40example.invalid",
        "/verify?type=recovery&email=morgan%40example.invalid",
        sign,
        `/share/${tokens.share}`,
      ],
    ],
    [
      "owner-extra",
      [
        "/dashboard",
        "/activity",
        `${project}/files`,
        `${project}/files/${ids.asset}`,
        `/contracts/${ids.contract}`,
        handoff(teamThread),
        teamThread,
      ],
      "owner",
    ],
    [
      "client-extra",
      [
        "/portal",
        `/portal${project}/files`,
        `/portal/projects/${ids.reviewProject}/files`,
        "/portal/documents",
        "/portal/onboarding",
        handoff(clientThread),
        clientThread,
      ],
      "client",
    ],
    ["empty-extra", ["/dashboard"], "empty"],
    ["domain-rewrite", ["/"], undefined, `http://missing.localhost:${appPort}`],
  ];
  const baselineGroups = [
    [
      "public",
      [
        "/",
        "/login",
        "/sign-up",
        "/verify?email=morgan%40example.invalid",
        "/verify?type=signup&email=morgan%40example.invalid",
        "/verify?type=recovery&email=morgan%40example.invalid",
        "/forgot-password",
        "/onboarding",
        "/update-password",
        "/domain-not-found",
        "/this-route-does-not-exist",
        "/client/auth",
        `/client/auth?token=${tokens.invite}`,
        "/invite/accept",
        `/invite/accept?token=${tokens.invite}`,
        sign,
        success,
        `${sign}/success`,
        `/sign/${tokens.signed}`,
        "/sign/invalid",
        "/sign/invalid/success",
        `/share/${tokens.share}`,
        `/share/${tokens.lockedShare}`,
        "/share/invalid",
        `/csat/${tokens.survey}`,
        `/csat/${tokens.submittedSurvey}`,
        `/csat/${tokens.expiredSurvey}`,
        "/csat/invalid",
      ],
    ],
    [
      "owner",
      [
        ...ownerLists,
        ...settings,
        `/clients/${ids.client}`,
        project,
        `${project}/files`,
        `${project}/files/${ids.asset}`,
        `${project}/invoices`,
        `/invoices/${ids.invoice}`,
        `/invoices/${ids.draftInvoice}/edit`,
        `/contracts/${ids.contract}`,
        `/contracts/${ids.draftContract}`,
        `/projects/${ids.draftContract}/files/${ids.asset}`,
        handoff(teamThread),
        teamThread,
      ],
    ],
    [
      "client",
      [
        "/portal",
        "/portal/projects",
        `/portal${project}`,
        `/portal${project}/files`,
        `/portal/projects/${ids.reviewProject}/files`,
        "/portal/documents",
        "/portal/messages",
        "/portal/invoices",
        `/portal/invoices/${ids.invoice}`,
        "/portal/onboarding",
        "/portal/timeline",
        "/portal/digests",
        "/portal/settings",
        `/portal/invoices/${ids.draftContract}`,
        handoff(clientThread),
        clientThread,
      ],
    ],
    ["empty", [...ownerLists, "/switch-org", "/onboarding/add-client"]],
    ["onboarding", ["/onboarding", "/update-password"]],
    supplementalGroups.at(-1),
    [
      "outage",
      [
        "/login",
        sign,
        success,
        `/share/${tokens.share}`,
        `/csat/${tokens.survey}`,
      ],
    ],
    ["outage-owner", ["/dashboard"]],
  ];

  const retries = baselineGroups.flatMap(([group, routes, state, origin]) => {
    const entries = reports[group];
    if (!entries) return [];
    const missed = entries.filter((entry) => !entry.file);
    if (entries.length && missed.length === 0) return [];
    const replacements = Object.entries({
      ...previous.ids,
      ...previous.tokens,
    });
    const current = { ...ids, ...tokens };
    const paths = missed.map(({ route }) =>
      replacements.reduce(
        (path, [key, oldValue]) =>
          current[key] ? path.replaceAll(oldValue, current[key]) : path,
        route,
      ),
    );
    const account = state ?? (group === "outage-owner" ? "owner" : group);
    // With a historical report and no saved manifest the old token routes
    // cannot be replayed verbatim. Use this run's generated URLs for the group.
    const retryRoutes =
      paths.length && paths.every((path) => routes.includes(path))
        ? paths
        : routes;
    return [
      [
        `retry-${group}`,
        [...new Set(retryRoutes)],
        account,
        origin,
        group.startsWith("outage"),
      ],
    ];
  });
  const groups = supplemental
    ? [...supplementalGroups, ...retries]
    : baselineGroups;
  let failed = false;
  for (const [group, routes, state, origin = base, retryOutage] of groups) {
    const outage = retryOutage || group.startsWith("outage");
    if (outage) await setRedisOutage(true);
    const account = state ?? (group === "outage-owner" ? "owner" : group);
    const stateArgs = ["owner", "client", "empty", "onboarding"].includes(
      account,
    )
      ? ["--state", join(root, `${account}.json`)]
      : [];
    const child = spawn(
      process.execPath,
      [
        "scripts/agent/screenshot.mjs",
        "--label",
        "before",
        "--group",
        group,
        "--out",
        root,
        "--base",
        origin,
        "--ready",
        base,
        "--parallel",
        "2",
        "--settle",
        "8000",
        ...stateArgs,
        ...routes,
      ],
      { stdio: "inherit", signal: shutdown.signal },
    );
    const [code] = await once(child, "exit");
    if (outage) await setRedisOutage(false);
    const entries = await readFile(
      join(output, group, "report.json"),
      "utf8",
    ).then(JSON.parse, (error) => {
      if (error.code !== "ENOENT") throw error;
      return [];
    });
    reports[group] = entries;
    await writeGallery(reports);
    if (
      code !== 0 ||
      entries.length !== routes.length * 6 ||
      entries.some((entry) => !entry.file)
    ) {
      failed = true;
      console.error(
        `Required screenshots missing for ${group}. See its capture report.`,
      );
    }
    if (group === "domain-rewrite") {
      const documents = await saveDocuments(ids, accounts.owner);
      await writeFile(
        join(output, "documents", "report.json"),
        JSON.stringify(documents, null, 2),
      );
      const links = documents
        .filter((entry) => entry.file)
        .map((entry) => `<li><a href="${entry.file}">${entry.file}</a></li>`);
      await writeFile(
        join(output, "documents", "index.html"),
        `<!doctype html><meta charset="utf-8"><title>Demo PDFs</title><h1>Demo PDFs</h1><ul>${links.join("")}</ul><a href="report.json">Download report</a>`,
      );
      if (documents.some((entry) => !entry.file)) {
        failed = true;
        console.error("Required demo PDFs missing. See documents/report.json.");
      }
      try {
        await verifyWorkspaceSwitch(accounts);
      } catch (error) {
        failed = true;
        console.error(error);
      }
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv.includes("--prepare")) {
  await prepare();
} else {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => shutdown.abort());
  }
  const server = spawn(
    "bun",
    [
      "--no-env-file",
      "e2e/fixtures/portal-shell.ts",
      String(appPort),
      String(authPort),
      "--design-demo",
    ],
    {
      stdio: "inherit",
    },
  );
  const stopped = once(server, "exit");
  try {
    await captureBaseline();
  } finally {
    server.kill("SIGTERM");
    await stopped;
  }
}
