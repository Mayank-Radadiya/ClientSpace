import "./runtime";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import * as nextHeaders from "next/headers";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import PublicSharePage from "@/app/(public)/share/[token]/page";
import { GET as download } from "@/app/api/share/[token]/download/route";
import { POST as verifyPassword } from "@/app/api/share/[token]/password/route";
import { readShare } from "@/features/share-links/server/public-share";
import { SHARE_COOKIE_NAME } from "@/features/share-links/server/security";
import { proxy } from "@/proxy";
import { appRouter } from "@/trpc/root";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import { a, b, seedIsolationFixtures } from "./fixtures";
import { become, integrations, resetRuntime } from "./runtime";

// Configured production quotas use an external-service double; local budget tests stay real.
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn();
    limit = async () => ({ success: true });
  },
}));

const rpc = appRouter.createCaller({
  userId: b.owner,
  orgId: b.id,
  role: "owner",
  availableOrgs: [],
}).shareLinks;
const project = { entityType: "project", entityId: a.project } as const;
const asset = { entityType: "asset", entityId: a.asset } as const;
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const unusedToken = Buffer.alloc(32, 9).toString("base64url");
const password = "fixture-password";

function postPassword(
  token: string,
  attempt: string,
  origin = "http://localhost:3100",
  address?: string,
) {
  return verifyPassword(
    new NextRequest(`http://localhost:3100/api/share/${token}/password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin,
        ...(address && { "x-vercel-forwarded-for": address }),
      },
      body: JSON.stringify({ password: attempt }),
    }),
    { params: Promise.resolve({ token }) },
  );
}

describe.runIf(hasPostgres18)(
  "public share links against production grants",
  () => {
    beforeAll(async () => {
      await startIsolationDatabase();
      await installStorageLock();
      const connection = await sql.reserve();
      try {
        await connection.unsafe(
          readFileSync(
            new URL(
              "../../supabase/migrations/phase13-p4-features-rls.sql",
              import.meta.url,
            ),
            "utf8",
          ),
        );
      } catch (error) {
        await connection`ROLLBACK`;
        throw error;
      } finally {
        connection.release();
      }
      await seedIsolationFixtures();
    }, 60_000);
    afterAll(stopIsolationDatabase);
    beforeEach(async () => {
      resetRuntime();
      await sql`DELETE FROM share_links`;
      become(a.owner);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });

    it("enforces the active organization for all management operations", async () => {
      const { id } = await rpc.createLink(project);
      become(b.owner, b.id);
      await expect(rpc.listLinks(project)).resolves.toEqual([]);
      await expect(rpc.createLink(project)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(rpc.createLink(asset)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(rpc.revokeLink({ id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      become(a.owner);
      await expect(rpc.listLinks(project)).resolves.toEqual([
        expect.objectContaining({ id, revokedAt: null }),
      ]);
    });

    it("denies clients on reads and writes even when the caller context says owner", async () => {
      const { id } = await rpc.createLink(project);
      become(a.clientUser);
      for (const operation of [
        () => rpc.listLinks(project),
        () => rpc.createLink(project),
        () => rpc.revokeLink({ id }),
      ]) {
        await expect(operation()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    });

    it("issues a raw token once and uses authenticated-safe SQL projections", async () => {
      const first = await rpc.createLink({ ...project, password });
      const [grants] = await sql`
      SELECT has_column_privilege('authenticated', 'share_links', 'token', 'SELECT') AS token,
        has_column_privilege('authenticated', 'share_links', 'token_hash', 'SELECT') AS token_hash,
        has_column_privilege('authenticated', 'share_links', 'password_hash', 'SELECT') AS password_hash
    `;
      expect(grants).toEqual({
        token: false,
        token_hash: false,
        password_hash: false,
      });
      const second = await rpc.createLink(project);

      const [row] = await sql`
      SELECT token, token_hash, password_hash FROM share_links WHERE id = ${first.id}
    `;
      const [other] =
        await sql`SELECT token FROM share_links WHERE id = ${second.id}`;
      expect(row?.token_hash).toBe(digest(first.token));
      expect(row?.token).toMatch(/^hashed:[0-9a-f-]{36}$/);
      expect(row?.token).not.toBe(first.token);
      expect(other?.token).not.toBe(row?.token);
      expect(row?.password_hash).not.toBe(password);
      expect(first).toEqual({ id: first.id, token: first.token });

      const links = await rpc.listLinks(project);
      expect(links).toHaveLength(2);
      expect(links.find((link) => link.id === first.id)).toEqual({
        id: first.id,
        createdAt: expect.any(Date),
        expiresAt: null,
        revokedAt: null,
        viewCount: 0,
        maxViews: null,
      });
    });

    it("rejects unknown and legacy tokens, expired links and revoked links", async () => {
      const expired = await rpc.createLink(project);
      await sql`UPDATE share_links SET expires_at = now() - interval '1 second' WHERE id = ${expired.id}`;
      const revoked = await rpc.createLink(project);
      await rpc.revokeLink({ id: revoked.id });
      const [legacy] =
        await sql`SELECT token FROM share_links WHERE id = ${revoked.id}`;

      for (const token of [
        "invalid-token",
        unusedToken,
        legacy!.token,
        expired.token,
        revoked.token,
      ]) {
        await expect(readShare(token)).resolves.toEqual({
          state: "unavailable",
        });
      }
      expect(
        await sql`SELECT view_count FROM share_links WHERE view_count <> 0`,
      ).toEqual([]);
    });

    it("lets exactly one unlocked concurrent reader consume the final view", async () => {
      const { id, token } = await rpc.createLink({ ...project, maxViews: 1 });
      const results = await Promise.all(
        Array.from({ length: 8 }, () => readShare(token)),
      );

      expect(results.filter((result) => result.state === "ready")).toEqual([
        {
          state: "ready",
          target: {
            kind: "project",
            name: a.name,
            status: "not_started",
            deadline: "2030-01-01",
          },
        },
      ]);
      expect(
        results.filter((result) => result.state === "unavailable"),
      ).toHaveLength(7);
      await expect(rpc.listLinks(project)).resolves.toEqual([
        expect.objectContaining({ id, viewCount: 1 }),
      ]);
    });

    it("validates the password POST, scopes the cookie, and invalidates it on change and revocation", async () => {
      const { id, token } = await rpc.createLink({ ...project, password });
      await expect(readShare(token)).resolves.toEqual({ state: "locked" });
      expect(
        (await postPassword(token, password, "https://outside.example")).status,
      ).toBe(403);
      expect((await postPassword(token, "wrong-password")).status).toBe(401);
      expect((await postPassword(unusedToken, "wrong-password")).status).toBe(
        401,
      );
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
      vi.stubEnv("NODE_ENV", "production");
      const response = await postPassword(token, password);

      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toContain(
        `Path=/share/${token}`,
      );
      expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
      expect(response.headers.get("set-cookie")).toMatch(/SameSite=lax/i);
      expect(response.headers.get("set-cookie")).toMatch(
        /(?:^|; )Secure(?:;|$)/i,
      );
      const cookie = response.cookies.get("share_unlock")?.value;
      expect(cookie).toBeTruthy();
      expect(
        await sql`SELECT view_count FROM share_links WHERE id = ${id}`,
      ).toEqual([{ view_count: 0 }]);
      const [saved] =
        await sql`SELECT password_hash FROM share_links WHERE id = ${id}`;
      await expect(readShare(token, cookie)).resolves.toMatchObject({
        state: "ready",
      });
      await sql`UPDATE share_links SET password_hash = 'changed-hash' WHERE id = ${id}`;
      await expect(readShare(token, cookie)).resolves.toEqual({
        state: "locked",
      });
      await sql`UPDATE share_links SET password_hash = ${saved!.password_hash} WHERE id = ${id}`;
      await rpc.revokeLink({ id });
      await expect(readShare(token, cookie)).resolves.toEqual({
        state: "unavailable",
      });
    });

    it("streams the final authorized asset view as a safe attachment and denies it after revocation", async () => {
      const { id, token } = await rpc.createLink({ ...asset, maxViews: 1 });
      const view = await readShare(token);
      expect(view).toMatchObject({
        state: "ready",
        target: {
          kind: "asset",
          name: a.name,
          status: "pending_review",
          downloadReceipt: expect.any(String),
        },
      });
      if (
        view.state !== "ready" ||
        view.target.kind !== "asset" ||
        !view.target.downloadReceipt
      ) {
        throw new Error("Missing authorized download receipt");
      }
      expect(JSON.stringify(view)).not.toContain(a.project);

      const context = { params: Promise.resolve({ token }) };
      const url = new URL(`http://localhost:3100/api/share/${token}/download`);
      expect((await download(new NextRequest(url), context)).status).toBe(404);
      url.searchParams.set("receipt", view.target.downloadReceipt);
      integrations.fetch.mockResolvedValueOnce(
        new Response("<svg/>", {
          headers: { "Content-Type": "image/svg+xml" },
        }),
      );
      const response = await download(new NextRequest(url), context);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Disposition")).toBe(
        'attachment; filename="Org_A"',
      );
      expect(response.headers.get("Content-Type")).toBe(
        "application/octet-stream",
      );
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(response.headers.has("Location")).toBe(false);
      expect(await response.text()).toBe("<svg/>");
      await expect(readShare(token)).resolves.toEqual({ state: "unavailable" });
      await rpc.revokeLink({ id });
      expect((await download(new NextRequest(url), context)).status).toBe(404);
    });

    it.each(["revocation", "password change"] as const)(
      "denies a download when a concurrent %s commits before authorization",
      async (change) => {
        vi.stubEnv("VERCEL", "1");
        const { id, token } = await rpc.createLink(asset);
        const view = await readShare(token);
        if (
          view.state !== "ready" ||
          view.target.kind !== "asset" ||
          !view.target.downloadReceipt
        ) {
          throw new Error("Missing authorized download receipt");
        }
        const url = new URL(
          `http://localhost:3100/api/share/${token}/download`,
        );
        url.searchParams.set("receipt", view.target.downloadReceipt);
        const request = new NextRequest(url, {
          headers: { "x-vercel-forwarded-for": "203.0.113.71" },
        });
        integrations.fetch.mockResolvedValueOnce(
          new Response("fixture download"),
        );

        let response: Promise<Response> | undefined;
        let finished = false;
        await sql.begin(async (writer) => {
          if (change === "revocation") {
            await writer`UPDATE share_links SET revoked_at = now() WHERE id = ${id}`;
          } else {
            await writer`UPDATE share_links SET password_hash = 'changed-fixture' WHERE id = ${id}`;
          }
          const [session] = await writer<
            { pid: number }[]
          >`SELECT pg_backend_pid() AS pid`;
          response = download(request, {
            params: Promise.resolve({ token }),
          }).finally(() => {
            finished = true;
          });
          await vi.waitFor(
            async () => {
              // A cold pool may connect after the transaction's first activity snapshot.
              await writer`SELECT pg_stat_clear_snapshot()`;
              const [waiter] = await writer<{ blocked: boolean }[]>`
              SELECT EXISTS (
                SELECT 1 FROM pg_stat_activity
                WHERE ${session!.pid} = ANY(pg_blocking_pids(pid))
              ) AS blocked
            `;
              expect(waiter?.blocked || finished).toBe(true);
            },
            { timeout: 3000 },
          );
        });

        expect((await response)?.status).toBe(404);
        expect(integrations.signDownload).not.toHaveBeenCalled();
      },
    );

    it("preserves the final unlocked view across HEAD and prefetch requests", async () => {
      const { id, token } = await rpc.createLink({
        ...project,
        maxViews: 1,
        password,
      });
      vi.stubEnv("VERCEL", "1");
      const unlocked = await postPassword(
        token,
        password,
        undefined,
        "203.0.113.72",
      );
      expect(unlocked.status).toBe(200);
      const unlock = unlocked.cookies.get(SHARE_COOKIE_NAME)?.value;
      expect(unlock).toBeTruthy();

      const url = `http://localhost:3100/share/${token}`;
      const cookie = `${SHARE_COOKIE_NAME}=${unlock}`;
      const speculative = [
        new NextRequest(url, {
          method: "HEAD",
          headers: { host: "localhost:3100", cookie },
        }),
        new NextRequest(url, {
          headers: { host: "localhost:3100", cookie, purpose: "prefetch" },
        }),
      ];
      for (const request of speculative) {
        const response = await proxy(request);
        expect(response.status).toBe(204);
      }
      const headers = vi.spyOn(nextHeaders, "headers");
      try {
        for (const name of [
          "next-router-prefetch",
          "next-router-segment-prefetch",
        ]) {
          headers.mockResolvedValueOnce(new Headers({ cookie, [name]: "1" }));
          await expect(
            PublicSharePage({ params: Promise.resolve({ token }) }),
          ).resolves.toBeNull();
        }
      } finally {
        headers.mockRestore();
      }
      expect(
        await sql`SELECT view_count FROM share_links WHERE id = ${id}`,
      ).toEqual([{ view_count: 0 }]);
      await expect(readShare(token, unlock)).resolves.toMatchObject({
        state: "ready",
      });
      await expect(readShare(token, unlock)).resolves.toEqual({
        state: "unavailable",
      });
    });

    it("stops repeated password requests before a valid password can be tried", async () => {
      vi.stubEnv("VERCEL", "1");
      const { token } = await rpc.createLink({ ...project, password });
      const address = "203.0.113.5";
      for (let attempt = 0; attempt < 5; attempt++) {
        expect(
          (await postPassword(token, "wrong-password", undefined, address))
            .status,
        ).toBe(401);
      }
      const response = await postPassword(token, password, undefined, address);
      expect(response.status).toBe(429);
      expect(response.cookies.getAll()).toEqual([]);
    });

    it("withholds a download whose recorded storage key crosses the project boundary", async () => {
      const { token } = await rpc.createLink(asset);
      const view = await readShare(token);
      if (
        view.state !== "ready" ||
        view.target.kind !== "asset" ||
        !view.target.downloadReceipt
      ) {
        throw new Error("Missing authorized download receipt");
      }
      const [version] =
        await sql`SELECT storage_path FROM file_versions WHERE id = ${a.version}`;
      const context = { params: Promise.resolve({ token }) };
      try {
        await sql`UPDATE file_versions SET storage_path = ${`${b.id}/${b.project}/fixture.pdf`} WHERE id = ${a.version}`;
        const url = new URL(
          `http://localhost:3100/api/share/${token}/download`,
        );
        url.searchParams.set("receipt", view.target.downloadReceipt);
        expect((await download(new NextRequest(url), context)).status).toBe(
          404,
        );
        expect(integrations.signDownload).not.toHaveBeenCalled();
      } finally {
        await sql`UPDATE file_versions SET storage_path = ${version!.storage_path} WHERE id = ${a.version}`;
      }
    });
  },
);
