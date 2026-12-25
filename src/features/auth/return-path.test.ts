import { describe, expect, it } from "vitest";
import { getLoginReturnPath } from "./return-path";

describe("login return path", () => {
  it.each(["/portal", "/projects?term=design%20review#latest", "/"])(
    "preserves %s",
    (next) => expect(getLoginReturnPath(next)).toBe(next),
  );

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
