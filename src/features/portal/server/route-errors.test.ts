import { TRPCError } from "@trpc/server";
import { expect, it, vi } from "vitest";
import { notFoundOnInaccessible } from "./route-errors";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("next 404");
  },
}));

it.each(["FORBIDDEN", "NOT_FOUND"] as const)(
  "routes %s to not found",
  (code) => {
    expect(() => notFoundOnInaccessible(new TRPCError({ code }))).toThrow(
      "next 404",
    );
  },
);

it("lets an operational failure reach the route retry boundary", () => {
  const error = new TRPCError({
    code: "BAD_GATEWAY",
    message: "Storage unavailable",
  });
  expect(() => notFoundOnInaccessible(error)).toThrow(error);
});
