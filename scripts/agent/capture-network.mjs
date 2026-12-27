import { createServer, request } from "node:http";
import { request as requestHttps } from "node:https";
import { once } from "node:events";

export function loopbackUrl(value, base) {
  const url = new URL(value, base);
  const loopback =
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    /^(?:[a-z0-9-]+\.)+localhost$/.test(url.hostname);
  if (
    !loopback ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error("Capture URLs must use a loopback HTTP(S) origin.");
  }
  return url;
}

export function sameOriginUrl(value, origin) {
  const base = loopbackUrl(origin);
  const url = loopbackUrl(value, base);
  if (url.origin !== base.origin) {
    throw new Error(
      "Capture navigation and redirects must stay on the same origin.",
    );
  }
  return url;
}

export function redirectLocation(status, location) {
  return [301, 302, 303, 307, 308].includes(status) ? location : null;
}

function loopbackAddress(url) {
  return url.hostname === "[::1]" ? "::1" : "127.0.0.1";
}

function probe(url) {
  const secure = url.protocol === "https:";
  const send = secure ? requestHttps : request;
  const hostname = loopbackAddress(url);
  return new Promise((resolve) => {
    const req = send(
      {
        hostname,
        port: url.port || (secure ? 443 : 80),
        path: url.pathname + url.search,
        headers: { host: url.host },
        ...(secure && url.hostname !== hostname && url.hostname !== "[::1]"
          ? { servername: url.hostname }
          : {}),
        signal: AbortSignal.timeout(5000),
      },
      (res) => {
        res.destroy();
        resolve(res);
      },
    );
    req.on("error", () => resolve(null));
    req.end();
  });
}

export async function waitForLocalServer(value, attempts = 120) {
  const start = loopbackUrl(value);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let url = start;
    for (let hop = 0; hop < 10; hop += 1) {
      const response = await probe(url);
      if (!response) break;
      const location = redirectLocation(
        response.statusCode,
        response.headers.location,
      );
      if (!location) return;
      url = sameOriginUrl(location, url);
      if (hop === 9) throw new Error("Readiness redirect limit reached.");
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Server did not answer at ${start}`);
}

export const captureFailureHeader = "x-clientspace-capture-network-failure";

// Playwright routes only the first request in a browser redirect chain. The
// proxy validates each live HTTP hop before forwarding its response.
export async function startCaptureProxy() {
  const proxy = createServer((incoming, outgoing) => {
    let url;
    try {
      url = loopbackUrl(incoming.url);
      if (url.protocol !== "http:")
        throw new Error("Expected an HTTP request.");
    } catch {
      outgoing.writeHead(403).end("Blocked capture request.");
      return;
    }
    const headers = { ...incoming.headers, host: url.host };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    const upstream = request(
      {
        hostname: loopbackAddress(url),
        port: url.port || 80,
        path: url.pathname + url.search,
        method: incoming.method,
        headers,
      },
      (response) => {
        const status = response.statusCode ?? 502;
        const location = redirectLocation(status, response.headers.location);
        try {
          if (location) sameOriginUrl(location, url);
        } catch {
          response.destroy();
          outgoing
            .writeHead(502, {
              [captureFailureHeader]: "Blocked an off-origin browser redirect.",
            })
            .end("Blocked capture redirect.");
          return;
        }
        outgoing.writeHead(status, response.headers);
        response.on("error", () => outgoing.destroy());
        response.pipe(outgoing);
      },
    );
    upstream.on("error", () => {
      if (outgoing.headersSent) outgoing.destroy();
      else
        outgoing
          .writeHead(502, {
            [captureFailureHeader]: "Loopback server unavailable.",
          })
          .end("Loopback server unavailable.");
    });
    outgoing.on("close", () => upstream.destroy());
    incoming.pipe(upstream);
  });
  // TLS tunnels would hide redirect destinations from the capture proxy.
  proxy.on("connect", (_request, socket) => socket.destroy());
  proxy.on("upgrade", (_request, socket) => socket.destroy());
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  return {
    config: {
      server: `http://127.0.0.1:${proxy.address().port}`,
      bypass: "<-loopback>",
    },
    close: () => new Promise((resolve) => proxy.close(resolve)),
  };
}

export async function restrictBrowserRequests(
  context,
  origin,
  onBlockedNavigation = () => {},
) {
  await context.route("**/*", (route) => {
    const request = route.request();
    try {
      if (request.isNavigationRequest()) sameOriginUrl(request.url(), origin);
      else loopbackUrl(request.url());
    } catch (error) {
      if (request.isNavigationRequest()) onBlockedNavigation(error.message);
      return route.abort("blockedbyclient");
    }
    return route.continue();
  });
  await context.routeWebSocket("**/*", (socket) => socket.close());
}
