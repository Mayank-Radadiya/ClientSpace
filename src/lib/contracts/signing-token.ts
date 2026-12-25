import { createHash } from "node:crypto";
import { z } from "zod";

export const signingTokenSchema = z.uuidv4();

export function hashSigningToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}
