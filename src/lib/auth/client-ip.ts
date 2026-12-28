import { isIP } from "node:net";

function normalizeIp(value: string | null | undefined): string | null {
  const ip = value?.trim();
  if (!ip || ip.includes("%")) return null;
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version === 6) return new URL(`http://[${ip}]`).hostname.slice(1, -1);
  return null;
}

/** Read a client IP from the platform or a proxy configured by the deployment. */
export function getClientIp(headers: Pick<Headers, "get">): string | null {
  if (process.env.VERCEL === "1") {
    return normalizeIp(headers.get("x-vercel-forwarded-for"));
  }

  const header = process.env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (
    header &&
    /^[a-z0-9][a-z0-9-]*$/.test(header) &&
    !["forwarded", "x-forwarded-for", "x-vercel-forwarded-for"].includes(header)
  ) {
    return normalizeIp(headers.get(header));
  }

  // The origin must only be reachable through the proxy that appends this hop.
  if (process.env.TRUST_PROXY_X_FORWARDED_FOR === "true") {
    const chain = headers.get("x-forwarded-for");
    return normalizeIp(chain?.slice(chain.lastIndexOf(",") + 1));
  }

  return null;
}
