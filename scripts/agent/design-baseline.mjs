#!/usr/bin/env node
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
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
const completenessPath = join(output, "completeness.json");
const variants = [390, 768, 1440].flatMap((width) =>
  ["light", "dark"].map((theme) => ({ width, theme })),
);
const pdfNames = ["invoice.pdf", "signed-contract.pdf"];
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

function remapRoutes(previous, current) {
  const values = new Map(
    Object.entries(previous).map(([key, value]) => [value, current[key]]),
  );
  const patterns = [...values.keys()]
    .sort((a, b) => b.length - a.length)
    .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = patterns.length ? new RegExp(patterns.join("|"), "g") : null;
  return (route) =>
    pattern
      ? route.replace(pattern, (value) => values.get(value) ?? value)
      : route;
}

async function hasArtifact(group, file, extension) {
  if (
    typeof file !== "string" ||
    basename(file) !== file ||
    !file.endsWith(extension)
  ) {
    return false;
  }
  const artifact = await stat(join(output, group, file)).catch(() => null);
  return Boolean(artifact?.isFile() && artifact.size > 0);
}

async function inspectGroup(group, routes, entries, remap = (route) => route) {
  const rows = new Map();
  const files = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.route !== "string") continue;
    rows.set(
      JSON.stringify([remap(entry.route), entry.width, entry.theme]),
      entry,
    );
    if (entry.file) files.set(entry.file, (files.get(entry.file) ?? 0) + 1);
  }
  return (
    await Promise.all(
      routes.flatMap((route) =>
        variants.map(async ({ width, theme }) => {
          const entry = rows.get(JSON.stringify([route, width, theme]));
          const duplicate = files.get(entry?.file) > 1;
          if (!duplicate && (await hasArtifact(group, entry?.file, ".png")))
            return null;
          const retry = Boolean(entry?.failure && !entry.file);
          const reason = !entry
            ? "Missing report row"
            : duplicate
              ? `PNG shared by multiple report rows: ${entry.file}`
              : entry.file
                ? `Missing PNG on disk: ${entry.file}`
                : (entry.failure ?? "Report has no PNG");
          return { group, route, width, theme, reason, retry };
        }),
      ),
    )
  ).filter(Boolean);
}

async function reportMissing(
  missingGroups,
  missingVariants,
  missingPdfs,
  otherFailures,
) {
  await writeFile(
    completenessPath,
    JSON.stringify(
      { missingGroups, missingVariants, missingPdfs, otherFailures },
      null,
      2,
    ),
  );
  if (
    missingGroups.length ||
    missingVariants.length ||
    missingPdfs.length ||
    otherFailures.length
  ) {
    console.error(
      `Incomplete capture: ${missingGroups.length} missing groups, ${missingVariants.length} missing screenshot variants, ${missingPdfs.length} missing PDFs, ${otherFailures.length} other failures. See ${completenessPath}.`,
    );
    process.exitCode = 1;
  }
}

async function captureBaseline() {
  const supplemental = process.argv.includes("--supplement");
  await mkdir(output, { recursive: true });
  const reports = supplemental
    ? await readFile(reportPath, "utf8").then(
        (text) => z.record(z.string(), z.unknown()).parse(JSON.parse(text)),
        (error) => {
          if (error.code !== "ENOENT") throw error;
          return {};
        },
      )
    : {};
  const previous = supplemental
    ? await readFile(replayPath, "utf8").then(
        (text) =>
          manifest.pick({ ids: true, tokens: true }).parse(JSON.parse(text)),
        (error) => {
          if (error.code !== "ENOENT") throw error;
          return {};
        },
      )
    : {};
  if (!supplemental) await writeGallery(reports);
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

  const missingVariants = [];
  const missingPdfs = [];
  const otherFailures = [];
  let groups = baselineGroups;
  if (supplemental) {
    const missingGroups = baselineGroups
      .map(([group]) => group)
      .filter(
        (group) =>
          !Array.isArray(reports[group]) || reports[group].length === 0,
      );
    const remap = remapRoutes(
      { ...previous.ids, ...previous.tokens },
      { ...ids, ...tokens },
    );
    const coverage = await Promise.all(
      baselineGroups.map(([group, routes]) =>
        inspectGroup(group, routes, reports[group], remap),
      ),
    );
    const gaps = coverage.flat();
    if (missingGroups.length || gaps.some((entry) => !entry.retry)) {
      const pdfs = await Promise.all(
        pdfNames.map(async (name) =>
          (await hasArtifact("documents", name, ".pdf")) ? null : name,
        ),
      );
      await reportMissing(missingGroups, gaps, pdfs.filter(Boolean), []);
      return;
    }
    const retries = baselineGroups.flatMap(
      ([group, , state, origin], index) => {
        const routes = [
          ...new Set(coverage[index].map((entry) => entry.route)),
        ];
        if (routes.length === 0) return [];
        const account = state ?? (group === "outage-owner" ? "owner" : group);
        return [
          [
            `retry-${group}`,
            routes,
            account,
            origin,
            group.startsWith("outage"),
          ],
        ];
      },
    );
    groups = [...supplementalGroups, ...retries];
  }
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
    const gaps = await inspectGroup(group, routes, entries);
    missingVariants.push(...gaps);
    if (code !== 0 && gaps.length === 0) {
      otherFailures.push(`Screenshot process failed for ${group}.`);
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
      for (const [index, name] of pdfNames.entries()) {
        if (
          documents[index]?.file !== name ||
          !(await hasArtifact("documents", name, ".pdf"))
        ) {
          missingPdfs.push(name);
        }
      }
      try {
        await verifyWorkspaceSwitch(accounts);
      } catch (error) {
        otherFailures.push(`Workspace switch failed: ${error.message}`);
      }
    }
  }
  await reportMissing([], missingVariants, missingPdfs, otherFailures);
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
