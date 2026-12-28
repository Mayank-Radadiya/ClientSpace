import {
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

export const SHARE_COOKIE_NAME = "share_unlock";
export const SHARE_PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const proofLifetime = { unlock: 30 * 60, download: 2 * 60 } as const;
export const SHARE_UNLOCK_SECONDS = proofLifetime.unlock;

type ProofPurpose = keyof typeof proofLifetime;
type ProofBinding = {
  id: string;
  tokenHash: string;
  passwordHash: string | null;
  versionId?: string;
};

/** Issue an opaque capability from 32 cryptographically random bytes. */
export function createShareToken() {
  return randomBytes(32).toString("base64url");
}

/** Derive the only database lookup key for a public token. */
export function hashShareToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

/** Store a salted, versioned scrypt verifier for the link password. */
export async function hashSharePassword(password: string) {
  const salt = randomBytes(16);
  const derived = await derivePassword(password, salt);
  return `scrypt-v1:${salt.toString("hex")}:${derived.toString("hex")}`;
}

/** Compare a candidate against a fixed-length scrypt verifier. */
export async function verifySharePassword(password: string, verifier: string) {
  const encoded = /^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{64})$/.exec(verifier);
  if (!encoded) return false;

  const derived = await derivePassword(
    password,
    Buffer.from(encoded[1]!, "hex"),
  );
  return timingSafeEqual(derived, Buffer.from(encoded[2]!, "hex"));
}

function signProof(
  purpose: ProofPurpose,
  binding: ProofBinding,
  expiresAt: number,
) {
  const root =
    process.env.INTERNAL_API_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const secret =
    process.env.SHARE_PROOF_SECRET?.trim() ||
    (root &&
      Buffer.from(
        hkdfSync("sha256", root, "", "clientspace:share-proof:v1", 32),
      ));
  if (!secret) return null;

  const passwordDigest =
    binding.passwordHash === null ? null : hashShareToken(binding.passwordHash);
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "clientspace:share:v1",
        purpose,
        binding.id,
        binding.tokenHash,
        passwordDigest,
        binding.versionId ?? null,
        expiresAt,
      ]),
    )
    .digest();
}

/** Issue a short-lived proof bound to the current link and password state. */
export function issueShareProof(
  purpose: ProofPurpose,
  binding: ProofBinding,
  now = Date.now(),
) {
  const expiresAt = Math.floor(now / 1000) + proofLifetime[purpose];
  const signature = signProof(purpose, binding, expiresAt);
  return signature ? `${expiresAt}.${signature.toString("hex")}` : null;
}

/** Verify the purpose, expiry, and current database binding of a proof. */
export function verifyShareProof(
  purpose: ProofPurpose,
  binding: ProofBinding,
  proof: string | null | undefined,
  now = Date.now(),
) {
  const parts = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(proof ?? "");
  if (!parts) return false;

  const expiresAt = Number(parts[1]);
  const remaining = expiresAt - Math.floor(now / 1000);
  if (remaining <= 0 || remaining > proofLifetime[purpose]) return false;

  const signature = signProof(purpose, binding, expiresAt);
  return (
    signature !== null &&
    timingSafeEqual(signature, Buffer.from(parts[2]!, "hex"))
  );
}

/** Produce a safe ASCII filename for a quoted Content-Disposition header. */
export function attachmentFilename(name: string) {
  return (
    name
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .replace(/^[^A-Za-z0-9]+/, "")
      .slice(0, 150) || "download"
  );
}
