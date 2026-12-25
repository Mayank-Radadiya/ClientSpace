import { timingSafeEqual } from "node:crypto";

/** Verify the shared credential for internal document requests. */
export function isInternalDocumentRequest(headers: Headers): boolean {
  const suppliedSecret = headers.get("x-internal-secret");
  const expectedSecret = process.env.INTERNAL_API_SECRET;
  if (!suppliedSecret || !expectedSecret) return false;

  const supplied = Buffer.from(suppliedSecret);
  const expected = Buffer.from(expectedSecret);
  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}
