import { describe, expect, it } from "vitest";
import { getResetTarget } from "./reset-guard";

const confirmed = ["--confirm-wipe"];
const local = "postgresql://user:pass@localhost:5432/database";
const remote = "postgresql://user:pass@test-db.example/database";
const testOverride = "I_KNOW_THIS_IS_TEST";

describe("reset guard", () => {
  it("rejects production even for a confirmed loopback target", () => {
    expect(() =>
      getResetTarget(confirmed, {
        NODE_ENV: "production",
        DATABASE_URL: local,
      }),
    ).toThrow("disabled in production");
  });

  it("requires the exact confirmation flag", () => {
    expect(() =>
      getResetTarget(["--confirm-wipe=true"], { DATABASE_URL: local }),
    ).toThrow("requires --confirm-wipe");
  });

  it.each(["localhost", "127.0.0.1", "[::1]"])(
    "accepts confirmed local host %s",
    (host) => {
      expect(
        getResetTarget(confirmed, {
          DATABASE_URL: `postgresql://user:pass@${host}:5432/database`,
        }).hostname,
      ).toBe(host);
    },
  );

  it.each([
    remote,
    "postgresql://localhost.example/database",
    "postgresql://localhost,test-db.example/database",
  ])("rejects an unapproved remote target %s", (DATABASE_URL) => {
    expect(() => getResetTarget(confirmed, { DATABASE_URL })).toThrow();
  });

  it("rejects remote test hosts even with the old override set", () => {
    const env = {
      NODE_ENV: "development",
      DATABASE_URL: remote,
      CLIENTSPACE_ALLOW_REMOTE_RESET: testOverride,
    };
    expect(() => getResetTarget(confirmed, env)).toThrow(
      "requires a loopback host",
    );
  });

  it.each([undefined, "malformed", "https://localhost"])(
    "rejects an invalid target (%s)",
    (DATABASE_URL) => {
      expect(() =>
        getResetTarget(confirmed, {
          DATABASE_URL,
        }),
      ).toThrow();
    },
  );
});
