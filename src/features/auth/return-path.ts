import { parseReturnPath, serializeReturnPath } from "@/lib/auth/return-path";

export { serializeReturnPath } from "@/lib/auth/return-path";

/** Return the dashboard when a login destination is missing or invalid. */
export function getLoginReturnPath(value: unknown): string {
  return serializeReturnPath(parseReturnPath(value) ?? "/dashboard");
}
