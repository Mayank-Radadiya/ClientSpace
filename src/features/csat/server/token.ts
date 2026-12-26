import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

const lifetimeSeconds = 7 * 24 * 60 * 60;
const claimsSchema = z.strictObject({
  orgId: z.uuid(),
  projectId: z.uuid(),
  clientId: z.uuid(),
  exp: z.number().int().positive(),
  nonce: z.string().regex(/^[a-f0-9]{32}$/),
});
type Claims = z.infer<typeof claimsSchema>;
export type SurveyTarget = Pick<Claims, "orgId" | "projectId" | "clientId">;

function signature(payload: string, secret: string) {
  // Keep CSAT signatures distinct from other uses of the internal secret.
  return createHmac("sha256", secret).update(`csat:v1:${payload}`).digest();
}

/** Sign a seven-day link for a specific project and its current client. */
export function issueSurveyToken(target: SurveyTarget, now = new Date()) {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret?.trim()) throw new Error("Survey signing is unavailable.");

  const claims = claimsSchema.parse({
    ...target,
    exp: Math.floor(now.getTime() / 1000) + lifetimeSeconds,
    nonce: randomBytes(16).toString("hex"),
  });
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${signature(payload, secret).toString("base64url")}`;
}

/** Verify the signature and expiry before returning any claims to server code. */
export function verifySurveyToken(
  raw: string,
  now = new Date(),
): { status: "unavailable" | "expired" } | { status: "valid"; claims: Claims } {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret?.trim() || raw.length > 512) return { status: "unavailable" };

  const [, payload, encodedSignature] =
    /^([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]{43})$/.exec(raw) ?? [];
  if (!payload || !encodedSignature) return { status: "unavailable" };
  const provided = Buffer.from(encodedSignature, "base64url");
  if (
    provided.toString("base64url") !== encodedSignature ||
    !timingSafeEqual(provided, signature(payload, secret))
  )
    return { status: "unavailable" };

  try {
    const body = Buffer.from(payload, "base64url");
    if (body.toString("base64url") !== payload)
      return { status: "unavailable" };
    const parsed = claimsSchema.safeParse(JSON.parse(body.toString("utf8")));
    if (!parsed.success) return { status: "unavailable" };
    if (now.getTime() >= parsed.data.exp * 1000) return { status: "expired" };
    return { status: "valid", claims: parsed.data };
  } catch {
    return { status: "unavailable" };
  }
}

/** Derive the only token identifier stored in the response table. */
export function hashSurveyToken(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}
