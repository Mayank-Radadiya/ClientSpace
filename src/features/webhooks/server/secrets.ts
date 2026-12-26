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

function encrypt(value: string, scope: SecretScope) {
  const key = encryptionKey();
  const nonce = randomBytes(12);
  const cipher = createCipheriv(algorithm, key, nonce);
  cipher.setAAD(context(scope));
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    nonce.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

function decrypt(
  payloadEnvelope: string,
  scope: SecretScope,
  expectedLength?: number,
) {
  const parts = payloadEnvelope.split(".");
  if (
    parts.length !== 3 ||
    parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))
  )
    throw new Error("Invalid webhook secret envelope");
  const [nonce, tag, payload] = parts.map((part) =>
    Buffer.from(part, "base64url"),
  );
  if (
    nonce?.length !== 12 ||
    tag?.length !== 16 ||
    !payload?.length ||
    (expectedLength !== undefined && payload.length !== expectedLength)
  ) {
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

/** Generate a single-use display value and an authenticated, versioned storage envelope. */
export function createSigningSecret(scope: SecretScope) {
  const secret = prefix + randomBytes(32).toString("base64url");
  return { secret, prefix, ciphertext: `${version}.${encrypt(secret, scope)}` };
}

/** Recover a secret only within its original organization and subscription. */
export function decryptSigningSecret(envelope: string, scope: SecretScope) {
  const marker = `${version}.`;
  if (!envelope.startsWith(marker))
    throw new Error("Invalid webhook secret envelope");
  return decrypt(envelope.slice(marker.length), scope, 49);
}

const slackPrefix = `enc:${version}:`;

function slackScope(orgId: string): SecretScope {
  return { orgId, subscriptionId: "slack_webhook" };
}

/** Seal a Slack destination using an organization-specific purpose. */
export function encryptSlackDestination(url: string, orgId: string) {
  return slackPrefix + encrypt(url, slackScope(orgId));
}

/** Open a Slack envelope or pass a legacy value to the destination validator. */
export function readSlackDestination(stored: string, orgId: string) {
  return stored.startsWith(slackPrefix)
    ? decrypt(stored.slice(slackPrefix.length), slackScope(orgId))
    : stored;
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
