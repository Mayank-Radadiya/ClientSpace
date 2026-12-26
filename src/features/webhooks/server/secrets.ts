import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";

type SecretScope = { orgId: string; subscriptionId: string };
const version = "v1";
const prefix = "whsec_";
const algorithm = "aes-256-gcm";

function encryptionKey() {
  const raw = process.env.WEBHOOK_ENCRYPTION_KEY;
  const key = Buffer.from(raw ?? "", "base64");
  if (key.length !== 32 || key.toString("base64") !== raw) {
    throw new Error("Webhook encryption key is missing or invalid");
  }
  return key;
}

function context({ orgId, subscriptionId }: SecretScope) {
  return Buffer.from(
    `clientspace-webhook:${version}:${orgId.toLowerCase()}:${subscriptionId.toLowerCase()}`,
  );
}

/** Generate a single-use display value and an authenticated, versioned storage envelope. */
export function createSigningSecret(scope: SecretScope) {
  const key = encryptionKey();
  const secret = prefix + randomBytes(32).toString("base64url");
  const nonce = randomBytes(12);
  const cipher = createCipheriv(algorithm, key, nonce);
  cipher.setAAD(context(scope));
  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  const ciphertext = [
    version,
    nonce.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
  return { secret, prefix, ciphertext };
}

/** Recover a secret only within its original organization and subscription. */
export function decryptSigningSecret(envelope: string, scope: SecretScope) {
  const parts = envelope.split(".");
  if (parts.length !== 4 || parts[0] !== version)
    throw new Error("Invalid webhook secret envelope");
  const [nonce, tag, payload] = parts
    .slice(1)
    .map((part) => Buffer.from(part, "base64url"));
  if (nonce?.length !== 12 || tag?.length !== 16 || payload?.length !== 49) {
    throw new Error("Invalid webhook secret envelope");
  }
  const decipher = createDecipheriv(algorithm, encryptionKey(), nonce, {
    authTagLength: 16,
  });
  decipher.setAAD(context(scope));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(payload), decipher.final()]).toString(
    "utf8",
  );
}

/** Sign the timestamp and the exact JSON bytes sent to the recipient. */
export function signWebhook(
  secret: string,
  rawBody: string,
  timestamp: number,
) {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
}
