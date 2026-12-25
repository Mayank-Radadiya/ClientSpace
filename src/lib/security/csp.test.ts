import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";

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
