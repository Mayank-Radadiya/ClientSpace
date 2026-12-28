import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { buildContentSecurityPolicy } from "./csp";

describe("global security headers", () => {
  it("uses supported permissions directives and preserves the other headers", async () => {
    const rules = await nextConfig.headers?.();
    const globalRule = rules?.find(({ source }) => source === "/(.*)");
    const headers = new Map(
      globalRule?.headers.map(({ key, value }) => [key, value]),
    );

    expect(headers.get("Permissions-Policy")).not.toContain("interest-cohort");
    expect(headers.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
    expect(headers.get("Content-Security-Policy")).toBe(
      buildContentSecurityPolicy(
        process.env.NODE_ENV,
        process.env.NEXT_PUBLIC_SUPABASE_URL,
      ),
    );
  });
});

describe("content security policy", () => {
  it("restricts production script execution and permits payment resources", () => {
    const csp = buildContentSecurityPolicy(
      "production",
      "https://project.supabase.co/path",
    );
    const directives = Object.fromEntries(
      csp.split("; ").map((directive) => {
        const [name, ...sources] = directive.split(" ");
        return [name, sources];
      }),
    );

    expect(csp).not.toContain("'unsafe-eval'");
    expect(directives["object-src"]).toEqual(["'none'"]);
    expect(directives["base-uri"]).toEqual(["'self'"]);
    expect(directives["form-action"]).toEqual(["'self'"]);
    expect(directives["script-src"]).toContain("https://js.stripe.com");
    expect(directives["connect-src"]).toEqual(
      expect.arrayContaining([
        "https://api.stripe.com",
        "https://hooks.stripe.com",
      ]),
    );
    expect(directives["frame-src"]).toEqual(
      expect.arrayContaining([
        "https://js.stripe.com",
        "https://hooks.stripe.com",
      ]),
    );
    expect(directives["img-src"]).toEqual(
      expect.arrayContaining([
        "https://*.stripe.com",
        "https://project.supabase.co",
        "https://*.s3.amazonaws.com",
        "https://*.r2.cloudflarestorage.com",
      ]),
    );
  });

  it("allows eval and local hot-reload sockets only in development", () => {
    const development = buildContentSecurityPolicy("development");
    expect(development).toContain("'unsafe-eval'");
    expect(development).toContain("ws://localhost:*");
    expect(buildContentSecurityPolicy("test")).not.toContain("'unsafe-eval'");
    expect(buildContentSecurityPolicy("production")).not.toContain(
      "ws://localhost:*",
    );
  });
});
