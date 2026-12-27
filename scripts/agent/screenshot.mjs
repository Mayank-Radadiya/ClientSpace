#!/usr/bin/env node
/**
 * Captures routes at three widths in light and dark, and records console errors and
 * sideways overflow. Output goes to <primary checkout>/.design-shots/<label>/ so that
 * the owner and reviewer worktrees can all open it.
 *
 * node scripts/agent/screenshot.mjs --label hero [--base URL] [--serve "cmd"]
 *   [--state auth.json] [--out .design-shots] [--group name] [--parallel 2] /route [/route...]
 */
import { execSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import {
  captureFailureHeader,
  loopbackUrl,
  restrictBrowserRequests,
  sameOriginUrl,
  startCaptureProxy,
  waitForLocalServer,
} from "./capture-network.mjs";

const WIDTHS = [390, 768, 1440];
const THEMES = ["light", "dark"];
const variants = WIDTHS.flatMap((width) =>
  THEMES.map((theme) => ({ width, theme })),
);

function parseArgs(argv) {
  const options = {
    base: "http://localhost:3100",
    label: "latest",
    routes: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith("--")) options[argv[i].slice(2)] = argv[(i += 1)];
    else options.routes.push(argv[i]);
  }
  if (options.routes.length === 0)
    throw new Error("Give at least one route, e.g. /");
  return options;
}

async function capture(browser, options, route, width, theme) {
  const entry = { route, width, theme, errors: [], pageErrors: [] };
  let context;
  try {
    context = await browser.newContext({
      viewport: { width, height: width < 500 ? 844 : 900 },
      colorScheme: theme,
      reducedMotion: "reduce",
      storageState: options.state,
      serviceWorkers: "block",
    });
    let blockedNavigation;
    await restrictBrowserRequests(context, options.base, (message) => {
      blockedNavigation = message;
    });
    await context.addInitScript(
      (value) => localStorage.setItem("theme", value),
      theme,
    );
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error") entry.errors.push(message.text());
    });
    page.on("pageerror", (error) => entry.pageErrors.push(error.message));
    page.on("response", (response) => {
      const failure = response.headers()[captureFailureHeader];
      if (!failure) return;
      if (response.request().isNavigationRequest()) blockedNavigation = failure;
      else entry.errors.push(failure);
    });

    const response = await page.goto(sameOriginUrl(route, options.base).href, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    entry.status = response?.status();
    entry.redirects = [];
    for (
      let request = response?.request().redirectedFrom();
      request;
      request = request.redirectedFrom()
    ) {
      entry.redirects.unshift({
        url: request.url(),
        status: (await request.response())?.status(),
      });
    }
    await page.waitForTimeout(1000);
    if (options.settle) {
      // Dev builds can compile the first data request after the shell has painted.
      await page
        .waitForLoadState("networkidle", { timeout: Number(options.settle) })
        .catch(() => {});
      await page
        .waitForFunction(
          () =>
            !document.querySelector(
              'main [data-slot="skeleton"], main .animate-pulse',
            ),
          undefined,
          { timeout: Number(options.settle) },
        )
        .catch(() => {});
    }
    // Scroll once so sections that render on view are present in the capture.
    const height = await page.evaluate(
      () => document.documentElement.scrollHeight,
    );
    for (let y = 0; y < height; y += 600) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(80);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    Object.assign(
      entry,
      await page.evaluate(() => ({
        heading:
          document
            .querySelector("h1, h2")
            ?.innerText?.trim()
            .replace(/\s+/g, " ") ?? document.title,
        skeletons: document.querySelectorAll(
          'main [data-slot="skeleton"], main .animate-pulse',
        ).length,
        overflow:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        themeClass: document.documentElement.className,
      })),
    );
    entry.finalUrl = page.url();
    if (blockedNavigation) throw new Error(blockedNavigation);
    sameOriginUrl(entry.finalUrl, options.base);
    const slug =
      route.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-") || "home";
    const safeSlug =
      slug.length > 85
        ? `${slug.slice(0, 70)}-${createHash("sha256").update(route).digest("hex").slice(0, 8)}`
        : slug;
    const file = `${safeSlug}__${width}__${theme}.png`;
    await page.screenshot({
      path: join(options.out, file),
      fullPage: true,
      timeout: 15000,
      style: "nextjs-portal { display: none !important; }",
    });
    if (blockedNavigation) throw new Error(blockedNavigation);
    entry.file = file;
  } catch (error) {
    entry.failure = error.message;
  } finally {
    await context?.close();
  }
  entry.errors = [...new Set(entry.errors)];
  entry.pageErrors = [...new Set(entry.pageErrors)];
  return entry;
}

function writeReports(options, report) {
  writeFileSync(
    join(options.out, "report.json"),
    JSON.stringify(report, null, 2),
  );
  const figures = report
    .filter((r) => r.file)
    .map(
      (r) =>
        `<figure><figcaption>${r.route.replaceAll("&", "&amp;").replaceAll("<", "&lt;")} ${r.width}px ${r.theme}</figcaption><a href="${r.file}"><img src="${r.file}" width="320" loading="lazy"></a></figure>`,
    )
    .join("\n");
  writeFileSync(
    join(options.out, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Screenshot capture</title><a href="report.json">Capture report</a><main style="display:flex;flex-wrap:wrap;gap:16px;align-items:start;font-family:sans-serif">${figures}</main>`,
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const gitDir = execSync(
    "git rev-parse --path-format=absolute --git-common-dir",
  )
    .toString()
    .trim();
  options.out = join(
    options.out ? resolve(options.out) : join(dirname(gitDir), ".design-shots"),
    options.label,
    options.group ?? "",
  );
  const parallel = Number(options.parallel ?? 1);
  if (!Number.isInteger(parallel) || parallel < 1 || parallel > 3) {
    throw new Error("--parallel must be 1, 2 or 3.");
  }
  mkdirSync(options.out, { recursive: true });

  const report = [];
  let server;
  let proxy;
  let browser;
  try {
    options.base = loopbackUrl(options.base).origin;
    if (!options.base.startsWith("http:")) {
      throw new Error(
        "The browser capture proxy requires a loopback HTTP base.",
      );
    }
    const ready = loopbackUrl(options.ready ?? options.base);
    for (const route of options.routes) sameOriginUrl(route, options.base);
    if (options.serve) {
      server = spawn(options.serve, {
        shell: true,
        detached: true,
        stdio: "inherit",
      });
    }
    await waitForLocalServer(ready);
    proxy = await startCaptureProxy();
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      proxy: proxy.config,
    });
    for (const route of options.routes) {
      const routeReport = [];
      for (let index = 0; index < variants.length; index += parallel) {
        const entries = await Promise.all(
          variants
            .slice(index, index + parallel)
            .map(({ width, theme }) =>
              capture(browser, options, route, width, theme),
            ),
        );
        routeReport.push(...entries);
      }
      // A cold compile or streamed redirect may outlast a navigation attempt.
      for (const entry of routeReport) {
        if (!entry.failure) {
          report.push(entry);
          continue;
        }
        const retry = await capture(
          browser,
          options,
          route,
          entry.width,
          entry.theme,
        );
        report.push({ ...retry, firstFailure: entry.failure });
      }
      writeReports(options, report);
    }
    const required = options.routes.length * variants.length;
    for (const entry of report) {
      if (entry.file && !existsSync(join(options.out, entry.file))) {
        delete entry.file;
        entry.failure = "Screenshot file is missing.";
      }
    }
    const bad = report.filter(
      (r) =>
        r.failure ||
        r.overflow ||
        r.errors.length ||
        r.pageErrors.length ||
        r.status >= 400,
    );
    const files = report.filter((r) => r.file).length;
    console.log(
      `${files}/${required} screenshots, ${bad.length} flagged: ${options.out}/index.html`,
    );
    if (files !== required) {
      process.exitCode = 1;
    }
  } catch (error) {
    for (const route of options.routes) {
      for (const { width, theme } of variants) {
        if (
          report.some(
            (entry) =>
              entry.route === route &&
              entry.width === width &&
              entry.theme === theme,
          )
        ) {
          continue;
        }
        report.push({
          route,
          width,
          theme,
          errors: [],
          pageErrors: [],
          failure: error.message,
        });
      }
    }
    throw error;
  } finally {
    try {
      writeReports(options, report);
    } finally {
      await browser?.close();
      await proxy?.close();
      if (
        server?.pid &&
        server.exitCode === null &&
        server.signalCode === null
      ) {
        process.kill(-server.pid, "SIGTERM");
      }
    }
  }
}

await main();
