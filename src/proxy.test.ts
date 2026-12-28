import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isClientspaceDomain, normalizeHostname, proxy } from "./proxy";

const { getUser, lookup, redisGet, redisSet, limit } = vi.hoisted(() => ({
  getUser: vi.fn(),
  lookup: vi.fn(),
  redisGet: vi.fn(),
  redisSet: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    {
      cookies,
    }: {
      cookies: { setAll: (values: { name: string; value: string }[]) => void };
    },
  ) => ({
    auth: { getUser: () => getUser(cookies.setAll) },
  }),
}));

vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: (operation: (tx: unknown) => unknown) =>
    operation({ query: { organizations: { findMany: lookup } } }),
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    get = redisGet;
    set = redisSet;
  },
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn();
    limit = limit;
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://clientspace.qzz.io");
  vi.stubEnv("VERCEL_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  getUser.mockResolvedValue({ data: { user: null } });
  lookup.mockResolvedValue([]);
  redisGet.mockResolvedValue(null);
  limit.mockResolvedValue({ success: true });
});

afterEach(() => vi.unstubAllEnvs());

it.each(["/dashboard", "/portal", "/api/trpc/example.write"])(
  "blocks authenticated %s during a configured limiter outage",
  async (path) => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
    getUser.mockResolvedValue({ data: { user: { id: "user" } } });
    limit.mockResolvedValue({ success: true, reason: "timeout" });
    const response = await proxy(request("clientspace.qzz.io", path));
    expect(response.status).toBe(503);
  },
);

it("blocks custom-host sign-in during a configured limiter outage", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  lookup.mockResolvedValue([{ id: "org", slug: "portal" }]);
  limit.mockRejectedValue(new Error("secret Redis URL"));
  const response = await proxy(request("portal.example", "/login", "POST"));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("secret");
});

it("keeps public auth forms readable without Redis in production", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const response = await proxy(request("clientspace.qzz.io", "/login"));
  expect(response.status).toBe(200);
});

it.each(["timeout", "exception", "production unconfigured"])(
  "rejects auth requests on %s with safe HTTP 503",
  async (failure) => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
    if (failure === "timeout")
      limit.mockResolvedValue({ success: true, reason: "timeout" });
    if (failure === "exception")
      limit.mockRejectedValue(new Error("secret Redis URL"));
    if (failure === "production unconfigured") {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    }
    const response = await proxy(
      request("clientspace.qzz.io", "/login", "POST"),
    );
    expect(response.status).toBe(503);
    expect(await response.text()).toBe(
      "Service temporarily unavailable. Please try again shortly.",
    );
  },
);

describe("first-party domains", () => {
  it.each([
    "localhost:3000",
    "127.0.0.1:3100",
    "[::1]:3100",
    "::1",
    " Clientspace.QZZ.io.:443 ",
    "preview.team.clientspace.qzz.io",
  ])("accepts %s", (host) => expect(isClientspaceDomain(host)).toBe(true));

  it.each([
    "evilclientspace.com",
    "evil.vercel.app",
    "clientspace.evil.com",
    "clientspace.qzz.io.other.example",
    "clientspace.qzz.io@elsewhere.example",
    "127.1",
    "bad..clientspace.qzz.io",
  ])("rejects %s", (host) => expect(isClientspaceDomain(host)).toBe(false));

  it("recognizes only exact configured app and Vercel deployment hosts", () => {
    const app = "https://app.example:3100/path";
    const preview = "clientspace-preview.vercel.app";
    expect(isClientspaceDomain("APP.example:443", app, preview)).toBe(true);
    expect(isClientspaceDomain(preview, app, preview)).toBe(true);
    expect(isClientspaceDomain("other.app.example", app, preview)).toBe(false);
    expect(isClientspaceDomain("other.vercel.app", app, preview)).toBe(false);
    expect(isClientspaceDomain("app.example", "app.example", preview)).toBe(
      false,
    );
    expect(normalizeHostname("example.com:99999")).toBeNull();
  });
});

const identityHeaders = ["x-org-id", "x-org-slug", "x-custom-domain"];

function request(host: string, path = "/", method = "GET") {
  return new NextRequest(`https://${host}${path}`, {
    method,
    headers: {
      host,
      "x-org-id": "spoofed",
      "x-org-slug": "spoofed",
      "x-custom-domain": "spoofed",
      "x-request-test": "preserved",
      cookie: "existing=1",
    },
  });
}

function forwardedHeaders(response: Response): Headers {
  const result = new Headers();
  const overrides = response.headers.get("x-middleware-override-headers");
  for (const name of overrides?.split(",") ?? []) {
    result.set(
      name,
      response.headers.get(`x-middleware-request-${name}`) ?? "",
    );
  }
  return result;
}

describe("proxy request headers", () => {
  it("strips tenant identity on pass-through", async () => {
    const response = await proxy(request("localhost:3000"));
    const headers = forwardedHeaders(response);
    for (const name of identityHeaders) expect(headers.has(name)).toBe(false);
    expect(headers.get("x-request-test")).toBe("preserved");
    expect(headers.get("cookie")).toBe("existing=1");
  });

  it("keeps sanitized headers and forwards the refreshed cookies", async () => {
    getUser.mockImplementationOnce(async (setAll) => {
      setAll([{ name: "refreshed", value: "1" }]);
      return { data: { user: null } };
    });
    const response = await proxy(request("localhost:3000"));
    const headers = forwardedHeaders(response);
    for (const name of identityHeaders) expect(headers.has(name)).toBe(false);
    expect(headers.get("cookie")).toContain("refreshed=1");
    expect(response.cookies.get("refreshed")?.value).toBe("1");
  });

  it.each(["GET", "HEAD", "POST"])(
    "leaves %s workspace handoff cookies to the route when the session has expired",
    async (method) => {
      const expiredSession = request(
        "clientspace.qzz.io",
        "/switch-org/open?next=%2Fportal",
        method,
      );
      expiredSession.cookies.set("sb-fixture-auth-token", "expired-session");
      getUser.mockImplementation(async (setAll) => {
        setAll([{ name: "sb-fixture-auth-token", value: "rotated-session" }]);
        return { data: { user: { id: "client" } } };
      });

      const response = await proxy(expiredSession);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get("x-middleware-next")).toBe("1");
      const headers = forwardedHeaders(response);
      expect(headers.get("cookie")).toContain(
        "sb-fixture-auth-token=expired-session",
      );
      for (const name of identityHeaders) expect(headers.has(name)).toBe(false);
      expect(getUser).not.toHaveBeenCalled();
    },
  );

  it("forwards verified tenant identity upstream on custom domain rewrites", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "user" } } });
    lookup.mockResolvedValueOnce([
      { id: "verified-id", slug: "verified-slug" },
    ]);
    const response = await proxy(request("portal.example:3100", "/work?tab=1"));
    const headers = forwardedHeaders(response);

    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://portal.example:3100/portal/work?tab=1",
    );
    expect(headers.get("x-org-id")).toBe("verified-id");
    expect(headers.get("x-org-slug")).toBe("verified-slug");
    expect(headers.get("x-custom-domain")).toBe("portal.example");
    for (const name of identityHeaders)
      expect(response.headers.has(name)).toBe(false);
  });

  it.each(["/api/trpc/portal.recentActivity", "/login"])(
    "keeps the existing route %s on a verified host",
    async (path) => {
      lookup.mockResolvedValueOnce([
        { id: "verified-id", slug: "verified-slug" },
      ]);
      const result = await proxy(request("portal.example", path));
      expect(result.headers.get("x-middleware-rewrite")).toBeNull();
      expect(forwardedHeaders(result).get("x-org-id")).toBe("verified-id");
    },
  );

  it.each(["/portal", "/portal/projects/project/files"])(
    "preserves the signed-in portal route %s",
    async (path) => {
      getUser.mockResolvedValueOnce({ data: { user: { id: "client" } } });
      lookup.mockResolvedValueOnce([
        { id: "verified-id", slug: "verified-slug" },
      ]);
      const response = await proxy(request("portal.example", path));
      expect(response.headers.get("x-middleware-rewrite")).toBeNull();
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(forwardedHeaders(response).get("x-org-id")).toBe("verified-id");
    },
  );

  it("does not redirect dashboard prefetches across hosts", async () => {
    const prefetch = request("portal.example", "/dashboard?_rsc=fixture");
    prefetch.headers.set("sec-fetch-dest", "empty");
    const response = await proxy(prefetch);
    expect(response.status).toBe(204);
    expect(response.headers.get("location")).toBeNull();
  });

  it.each(["invoices", "contracts"])(
    "preserves private %s PDF routes on a verified custom domain",
    async (type) => {
      lookup.mockResolvedValueOnce([
        { id: "verified-id", slug: "verified-slug" },
      ]);
      const result = await proxy(
        request(`pdf-${type}.example`, `/api/${type}/record/pdf`),
      );
      expect(lookup).toHaveBeenCalledOnce();
      expect(result.headers.get("x-middleware-rewrite")).toBeNull();
      expect(result.headers.get("x-middleware-next")).toBe("1");
      const headers = forwardedHeaders(result);
      expect(headers.get("x-org-id")).toBe("verified-id");
      expect(headers.get("x-org-slug")).toBe("verified-slug");
      expect(headers.get("x-custom-domain")).toBe(`pdf-${type}.example`);
      for (const name of identityHeaders)
        expect(result.headers.has(name)).toBe(false);
      expect(headers.get("cookie")).toBe("existing=1");
    },
  );

  it("strips tenant identity on unknown domain rewrites", async () => {
    const response = await proxy(request("unknown.example"));
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://unknown.example/domain-not-found",
    );
    const headers = forwardedHeaders(response);
    for (const name of identityHeaders) expect(headers.has(name)).toBe(false);
    expect(headers.get("x-request-test")).toBe("preserved");
  });

  it("routes by committed bindings while a lookup overlaps revocation and reassignment", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    const oldOrg = { id: "old-org", slug: "old" };
    const newOrg = { id: "new-org", slug: "new" };
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();

    redisSet.mockImplementation(async (_key, value) => {
      redisGet.mockResolvedValue(value);
    });
    lookup.mockImplementationOnce(async () => {
      started.resolve();
      await release.promise;
      return [oldOrg];
    });
    const concurrent = proxy(
      request("portal.example", "/api/invoices/fixture/pdf"),
    );
    await started.promise;

    const revoked = await proxy(
      request("portal.example", "/api/invoices/fixture/pdf"),
    );
    expect(forwardedHeaders(revoked).get("x-org-id")).toBeNull();

    lookup.mockResolvedValue([newOrg]);
    release.resolve();
    await concurrent;
    const reassigned = await proxy(
      request("portal.example", "/api/invoices/fixture/pdf"),
    );
    expect(forwardedHeaders(reassigned).get("x-org-id")).toBe("new-org");
  });

  it("sends password recovery to the first-party app from a custom host", async () => {
    const response = await proxy(request("portal.example", "/forgot-password"));
    expect(response.headers.get("location")).toBe(
      "https://clientspace.qzz.io/forgot-password",
    );
  });

  it.each(["/portal/update-password", "/update-password"])(
    "serves a signed-in custom-domain password page at %s",
    async (path) => {
      lookup.mockResolvedValue([{ id: "brand-org", slug: "portal" }]);
      getUser.mockResolvedValue({ data: { user: { id: "client" } } });
      const response = await proxy(request("portal.example", path));
      expect(response.status).toBe(200);
      expect(forwardedHeaders(response).get("x-org-id")).toBe("brand-org");
      if (path === "/update-password") {
        expect(response.headers.get("x-middleware-rewrite")).toBe(
          "https://portal.example/portal/update-password",
        );
      } else {
        expect(response.headers.get("x-middleware-next")).toBe("1");
      }
    },
  );

  it("keeps an expired branded password session on its same-origin login", async () => {
    lookup.mockResolvedValue([{ id: "brand-org", slug: "portal" }]);
    const response = await proxy(
      request("portal.example", "/portal/update-password"),
    );
    const url = new URL(response.headers.get("location")!);
    expect(url.origin).toBe("https://portal.example");
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toBe("/portal/update-password");
  });

  it("keeps a branded password form's success redirect on the verified portal", async () => {
    lookup.mockResolvedValue([{ id: "brand-org", slug: "portal" }]);
    getUser.mockResolvedValue({ data: { user: { id: "client" } } });
    const target = request("portal.example", "/dashboard");
    target.headers.set(
      "referer",
      "https://portal.example/portal/update-password",
    );
    const response = await proxy(target);
    expect(response.headers.get("location")).toBe(
      "https://portal.example/portal/settings",
    );
  });

  it("keeps the requested portal resource through custom-host sign-in", async () => {
    lookup.mockResolvedValueOnce([{ id: "org", slug: "portal" }]);
    const response = await proxy(
      request("portal.example", "/portal/invoices/abc?from=email"),
    );
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://portal.example");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe(
      "/portal/invoices/abc?from=email",
    );
  });

  it.each(["/signup", "/sign-up"])(
    "redirects custom-domain %s",
    async (path) => {
      const response = await proxy(request("portal.example", path));
      expect(response.headers.get("location")).toBe(
        "https://clientspace.qzz.io/dashboard",
      );
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  it("redirects authenticated users from the current sign-up route", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "user-id" } } });
    const response = await proxy(request("clientspace.qzz.io", "/sign-up"));
    expect(response.headers.get("location")).toBe(
      "https://clientspace.qzz.io/dashboard",
    );
  });
});

it.each([
  "/forgot-password",
  "/verify",
  "/update-password",
  "/invite/accept",
  "/portal/update-password",
])("applies the auth quota to %s submissions", async (path) => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  vi.stubEnv("VERCEL", "1");
  limit.mockResolvedValue({ success: false });
  const incoming = request("clientspace.qzz.io", path, "POST");
  incoming.headers.set("x-forwarded-for", "192.0.2.1");
  incoming.headers.set("x-vercel-forwarded-for", "203.0.113.5");
  expect((await proxy(incoming)).status).toBe(429);
  expect(limit).toHaveBeenCalledWith("auth_203.0.113.5");
  expect(getUser).not.toHaveBeenCalled();
});

it("permits local next start hosts and requires explicit hosted production opt-in", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("ALLOW_LOCAL_HOSTS", undefined);
  expect(isClientspaceDomain("localhost:3000")).toBe(true);
  expect(isClientspaceDomain("127.0.0.1:3000")).toBe(true);
  vi.stubEnv("VERCEL_ENV", "production");
  expect(isClientspaceDomain("localhost:3000", "https://localhost:3000")).toBe(
    false,
  );
  expect((await proxy(request("127.0.0.1:3000"))).status).toBe(404);
  vi.stubEnv("ALLOW_LOCAL_HOSTS", "true");
  expect(isClientspaceDomain("127.0.0.1:3000")).toBe(true);
});
