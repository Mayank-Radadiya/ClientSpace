import { TRPCError } from "@trpc/server";
import { notFound } from "next/navigation";

/** Treat known resource absence and access failures as not found. */
export function notFoundOnInaccessible(error: unknown): never {
  if (
    error instanceof TRPCError &&
    (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")
  ) {
    notFound();
  }
  throw error;
}
