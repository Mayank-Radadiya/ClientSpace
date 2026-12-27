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
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const WIDTHS = [390, 768, 1440];
const THEMES = ["light", "dark"];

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

async function waitFor(url, attempts = 120) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`Server did not answer at ${url}`);
}

async function capture(browser, options, route, width, theme) {
  const entry = { route, width, theme, errors: [], pageErrors: [] };
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    colorScheme: theme,
    reducedMotion: "reduce",
    storageState: options.state,
  });
  try {
    await context.addInitScript(
      (value) => localStorage.setItem("theme", value),
      theme,
    );
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error") entry.errors.push(message.text());
    });
    page.on("pageerror", (error) => entry.pageErrors.push(error.message));

    const response = await page.goto(options.base + route, {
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
    entry.file = file;
  } catch (error) {
    entry.failure = error.message;
  } finally {
    await context.close();
  }
  entry.errors = [...new Set(entry.errors)];
  entry.pageErrors = [...new Set(entry.pageErrors)];
  return entry;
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

  const server = options.serve
    ? spawn(options.serve, { shell: true, detached: true, stdio: "inherit" })
    : null;
  let browser;
  try {
    await waitFor(options.ready ?? options.base);
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
    });
    const report = [];
    for (const route of options.routes) {
      const variants = WIDTHS.flatMap((width) =>
        THEMES.map((theme) => ({ width, theme })),
      );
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
      writeFileSync(
        join(options.out, "report.json"),
        JSON.stringify(report, null, 2),
      );
    }
    const figures = report
      .filter((r) => r.file)
      .map(
        (r) =>
          `<figure><figcaption>${r.route.replaceAll("&", "&amp;").replaceAll("<", "&lt;")} ${r.width}px ${r.theme}</figcaption><a href="${r.file}"><img src="${r.file}" width="320" loading="lazy"></a></figure>`,
      )
      .join("\n");
    writeFileSync(
      join(options.out, "index.html"),
      `<!doctype html><meta charset="utf-8"><title>${options.label}</title><body style="display:flex;flex-wrap:wrap;gap:16px;align-items:start;font-family:sans-serif">${figures}`,
    );
    const bad = report.filter(
      (r) =>
        r.failure ||
        r.overflow ||
        r.errors.length ||
        r.pageErrors.length ||
        r.status >= 400,
    );
    console.log(
      `${report.filter((r) => r.file).length}/${report.length} screenshots, ${bad.length} flagged: ${options.out}/index.html`,
    );
  } finally {
    await browser?.close();
    if (server) process.kill(-server.pid, "SIGTERM");
  }
}

await main();
