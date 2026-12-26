import { describe, expect, it } from "vitest";
import { getLoginReturnPath } from "./return-path";

describe("login return path", () => {
  it.each(["/portal", "/projects?term=design%20review#latest", "/"])(
    "preserves %s",
    (next) => expect(getLoginReturnPath(next)).toBe(next),
  );

  it.each([
    [
      "/projects/café?name=東京#résumé",
      "/projects/caf%C3%A9?name=%E6%9D%B1%E4%BA%AC#r%C3%A9sum%C3%A9",
    ],
    ["/projects/a;b?filter=c;d#e;f", "/projects/a%3Bb?filter=c%3Bd#e%3Bf"],
  ])("serializes %s for the redirect header", (next, expected) => {
    expect(getLoginReturnPath(next)).toBe(expected);
    expect(getLoginReturnPath(expected)).toBe(expected);
  });

  it.each([
    undefined,
    ["/portal"],
    "portal",
    "https://example.invalid/path",
    "https://clientspace.invalid/path",
    "//example.invalid",
    "/\\example.invalid",
    "/%2fexample.invalid",
    "/%5Cexample.invalid",
    "/%252fexample.invalid",
    "/%25%32%66example.invalid",
    "/.//example.invalid",
    "/\texample.invalid",
    "/project\n",
    "/project%0d",
    "/project%C2%85",
  ])("falls back for %j", (next) => {
    expect(getLoginReturnPath(next)).toBe("/dashboard");
  });
});
