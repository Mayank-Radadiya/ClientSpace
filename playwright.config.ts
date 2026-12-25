import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `bunx next start -H localhost -p ${port}`,
    url: baseURL,
    env: {
      STRIPE_WEBHOOK_SECRET: "whsec_playwright_fixture",
      STRIPE_SECRET_KEY: "sk_test_playwright_fixture",
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
