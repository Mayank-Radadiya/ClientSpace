import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

it.each(["", "postgres://demo:private@remote.invalid/app"])(
  "refuses an absent or remote demo target without disclosing the URL (%#)",
  (url) => {
    const result = spawnSync("bun", ["--no-env-file", "src/db/seed.ts"], {
      encoding: "utf8",
      env: { NODE_ENV: "test", PATH: process.env.PATH, DATABASE_URL: url },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Seed incomplete");
    expect(result.stderr).not.toContain("private");
    expect(result.stdout).toBe("");
  },
);
