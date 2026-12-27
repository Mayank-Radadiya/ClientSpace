#!/usr/bin/env node
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { z } from "zod";

const appPort = 3170;
const authPort = 3171;
const base = `http://127.0.0.1:${appPort}`;
const auth = `http://127.0.0.1:${authPort}`;
const root = resolve(".design-shots");
const output = join(root, "before");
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
    const response = await fetch(`${auth}/design-demo`).catch(() => null);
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
    const response = await fetch(base + route, {
      redirect: "manual",
      headers: {
        cookie: `sb-127-auth-token=${owner.session}; active_org_id=${owner.orgId}; has_org=true`,
      },
    });
    const location = response.headers.get("location");
    const entry = { route, status: response.status };
    if (
      response.status === 302 &&
      location &&
      new URL(location).origin === auth
    ) {
      const file = await fetch(location, { redirect: "error" });
      entry.storageStatus = file.status;
      const bytes = Buffer.from(await file.arrayBuffer());
      if (file.ok && bytes.subarray(0, 5).toString() === "%PDF-") {
        await writeFile(join(folder, name), bytes);
        entry.file = name;
      }
    }
    result.push(entry);
  }
  return result;
}

async function verifyWorkspaceSwitch(accounts) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const context = await browser.newContext({
      storageState: join(root, "owner.json"),
    });
    const page = await context.newPage();
    await page.goto(`${base}/switch-org`, { timeout: 60000 });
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
    await browser.close();
  }
}

async function captureBaseline() {
  const { ids, tokens, accounts } = await prepare();
  const project = `/projects/${ids.project}`;
  const sign = `/sign/${tokens.sign}`;
  const success = `/sign/${tokens.signed}/success`;
  const teamThread = `/messages?thread=${ids.thread}`;
  const clientThread = `/portal/messages?thread=${ids.thread}`;
  const handoff = (next) =>
    `/switch-org/open?${new URLSearchParams({ orgId: accounts.owner.orgId, next })}`;
  const supplemental = process.argv.includes("--supplement");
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

  await mkdir(output, { recursive: true });
  const reportPath = join(output, "report.json");
  const reports = supplemental
    ? JSON.parse(await readFile(reportPath, "utf8"))
    : {};
  const missing = (group) =>
    (reports[group] ?? [])
      .filter((entry) => !entry.file)
      .map((entry) => entry.route);
  const groups = supplemental
    ? supplementalGroups.map(([group, routes, account, origin]) => [
        group,
        [...new Set([...routes, ...missing(account)])],
        account,
        origin,
      ])
    : baselineGroups;
  for (const [group, routes, state, origin = base] of groups) {
    if (group === "outage") {
      const result = await fetch(`${auth}/redis/outage`, { method: "POST" });
      if (!result.ok) throw new Error("Could not start fixture Redis outage.");
    }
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
    if (code !== 0) throw new Error(`Capture failed for ${group}.`);
    reports[group] = JSON.parse(
      await readFile(join(output, group, "report.json"), "utf8"),
    );
    await writeFile(reportPath, JSON.stringify(reports, null, 2));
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
      await verifyWorkspaceSwitch(accounts);
    }
    const indexes = Object.keys(reports).map(
      (key) => `<li><a href="${key}/index.html">${key}</a></li>`,
    );
    await writeFile(
      join(output, "index.html"),
      `<!doctype html><meta charset="utf-8"><title>ClientSpace before</title><h1>ClientSpace before</h1><ul>${indexes.join("")}</ul><p><a href="documents/index.html">Invoice and contract PDFs</a></p><a href="report.json">Capture report</a>`,
    );
  }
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
