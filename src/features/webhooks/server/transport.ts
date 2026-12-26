import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { checkServerIdentity } from "node:tls";

const privateAddresses = new BlockList();
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

// IANA special-purpose ranges are conservatively excluded, including relay networks.
for (const [subnet, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  privateAddresses.addSubnet(subnet, prefix, "ipv4");
}
for (const [subnet, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  privateAddresses.addSubnet(subnet, prefix, "ipv6");
}

function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !privateAddresses.check(address, "ipv4");
  return (
    family === 6 &&
    publicV6.check(address, "ipv6") &&
    !privateAddresses.check(address, "ipv6")
  );
}

function canonicalHost(url: URL) {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

/** Apply the same HTTPS destination policy on registration and on every attempt. */
export function parseOutboundUrl(value: string): URL | null {
  if (
    value.length > 2048 ||
    !/^https:\/\//i.test(value) ||
    /[\s\\\u0000-\u001f\u007f]/.test(value) ||
    value.includes("#") ||
    value.split(/[/?#]/)[2]?.includes("@")
  )
    return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.hash
    )
      return null;
    const host = canonicalHost(url);
    if (isIP(host)) return isPublicAddress(host) ? url : null;
    if (
      !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(
        host,
      ) ||
      host.length > 253 ||
      /(?:^|\.)(localhost|local|internal|lan|corp|home|localdomain|onion)$/.test(
        host,
      )
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

export type DeliveryError =
  | "unsafe_destination"
  | "dns_failed"
  | "redirect"
  | "transport_failed"
  | "timed_out"
  | "http_error";

export type DeliveryResponse =
  | { status: number; error?: never }
  | { status: number | null; error: DeliveryError; retryable: boolean };

export const deliveryErrorMessages: Record<
  | DeliveryError
  | "invalid_event"
  | "unavailable_secret"
  | "inactive_subscription",
  string
> = {
  unsafe_destination: "Destination must resolve to public addresses",
  dns_failed: "Destination could not be resolved",
  redirect: "Destination returned a redirect",
  transport_failed: "Could not connect to the destination",
  timed_out: "Destination request timed out",
  http_error: "Destination returned an unsuccessful HTTP status",
  invalid_event: "This delivery cannot be replayed",
  unavailable_secret: "The signing secret is unavailable",
  inactive_subscription: "The subscription is inactive",
};

function noDnsRecord(error: unknown): string[] {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENODATA"
  )
    return [];
  throw error;
}

async function resolveAddresses(host: string, signal: AbortSignal) {
  if (isIP(host)) return [host];
  const resolver = new Resolver({ timeout: 2500, tries: 1 });
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const [v4, v6] = await Promise.all([
      resolver.resolve4(host + ".").catch(noDnsRecord),
      resolver.resolve6(host + ".").catch(noDnsRecord),
    ]);
    return [...v4, ...v6];
  } finally {
    cancel();
    signal.removeEventListener("abort", cancel);
  }
}

function resultForStatus(status: number | undefined): DeliveryResponse {
  if (!status || status < 100 || status > 599)
    return { status: null, error: "transport_failed", retryable: true };
  if (status >= 200 && status < 300) return { status };
  if (status >= 300 && status < 400)
    return { status, error: "redirect", retryable: false };
  return {
    status,
    error: "http_error",
    retryable: status === 408 || status === 429 || status >= 500,
  };
}

function send(
  url: URL,
  address: string,
  body: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const host = canonicalHost(url);
  return new Promise<DeliveryResponse>((resolve, reject) => {
    // The socket sees only a checked IP. TLS still authenticates the original destination.
    const req = request(
      {
        hostname: address,
        port: 443,
        method: "POST",
        path: url.pathname + url.search,
        servername: isIP(host) ? "" : host,
        checkServerIdentity: (_name, certificate) =>
          checkServerIdentity(host, certificate),
        rejectUnauthorized: true,
        agent: false,
        signal,
        maxHeaderSize: 16_384,
        headers: {
          ...headers,
          Host: url.host,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (response) => {
        // node:https never follows redirects. Discard the stream as soon as headers arrive.
        const result = resultForStatus(response.statusCode);
        response.destroy();
        resolve(result);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

/** Resolve, validate and pin the receiver's network address for one bounded HTTPS POST. */
export async function postOutboundWebhook(
  destination: string,
  body: string,
  headers: Record<string, string>,
): Promise<DeliveryResponse> {
  const url = parseOutboundUrl(destination);
  if (!url)
    return { status: null, error: "unsafe_destination", retryable: false };

  const signal = AbortSignal.timeout(5000);
  let addresses: string[];
  try {
    addresses = await resolveAddresses(canonicalHost(url), signal);
  } catch {
    return {
      status: null,
      error: signal.aborted ? "timed_out" : "dns_failed",
      retryable: true,
    };
  }
  const [address] = addresses;
  if (!address) return { status: null, error: "dns_failed", retryable: true };
  if (!addresses.every(isPublicAddress))
    return { status: null, error: "unsafe_destination", retryable: false };

  try {
    signal.throwIfAborted();
    return await send(url, address, body, headers, signal);
  } catch {
    return {
      status: null,
      error: signal.aborted ? "timed_out" : "transport_failed",
      retryable: true,
    };
  }
}
