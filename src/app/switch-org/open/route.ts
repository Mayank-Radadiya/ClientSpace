import { and, eq, ne } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { clients, organizations } from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import { getAppOrigin, getAppUrl } from "@/lib/app-url";
import { getUser } from "@/lib/auth/getUser";
import { setActiveOrg } from "@/lib/auth/orgSwitcher";
import {
  canOpenWorkspace,
  readWorkspaceHandoff,
  workspacePortalPath,
} from "@/lib/auth/portal-destination";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

const verified = and(
  eq(organizations.customDomainVerified, true),
  eq(organizations.customDomainStatus, "active"),
);

async function getPortalHost(orgId: string) {
  return withSystemRLS(async (tx) => {
    const organization = await tx.query.organizations.findFirst({
      where: and(eq(organizations.id, orgId), verified),
      columns: { customDomain: true },
    });
    const host = organization?.customDomain;
    if (
      !host ||
      host.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(host)
    )
      return null;

    const bindings = await tx.query.organizations.findMany({
      where: and(eq(organizations.customDomain, host), verified),
      columns: { id: true },
      limit: 2,
    });
    return bindings.length === 1 && bindings[0]?.id === orgId ? host : null;
  });
}

function sameOrigin(request: NextRequest): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const source =
    request.headers.get("origin") ?? request.headers.get("referer");
  if (!source) return false;

  const app = new URL(getAppOrigin());
  if (request.headers.get("host")?.toLowerCase() !== app.host) return false;

  try {
    return new URL(source).origin === app.origin;
  } catch {
    return false;
  }
}

async function authorize(request: NextRequest, authMode?: "read-only") {
  const target = readWorkspaceHandoff(request.nextUrl.searchParams);
  if (!target) {
    return {
      response: new NextResponse("Invalid workspace link.", {
        status: 400,
        headers,
      }),
    };
  }

  if (
    target.audience === "team" &&
    request.headers.get("host")?.toLowerCase() !== new URL(getAppOrigin()).host
  ) {
    return { response: new NextResponse(null, { status: 404, headers }) };
  }

  const user = await getUser(authMode);
  const path = workspacePortalPath(target.orgId, target.destination);
  if (!user) {
    const login = new URL(getAppUrl("/login"));
    login.searchParams.set("next", path);
    return { response: NextResponse.redirect(login, { status: 303, headers }) };
  }

  const context = { userId: user.id, orgId: target.orgId };
  const allowed = await withRLS(context, async (tx) => {
    const role = await getActiveOrgRole(tx, context);
    if (!canOpenWorkspace(target.audience, role)) return false;
    if (target.audience === "team") return true;

    // Archiving can leave the legacy login status active.
    const linked = await tx.query.clients.findFirst({
      where: and(
        eq(clients.orgId, context.orgId),
        eq(clients.userId, context.userId),
        eq(clients.status, "active"),
        ne(clients.lifecycleStatus, "archived"),
      ),
      columns: { id: true },
    });
    return Boolean(linked);
  });
  if (!allowed) {
    return {
      response: new NextResponse("Workspace unavailable.", {
        status: 404,
        headers,
      }),
    };
  }

  return { target, path };
}

/** Show confirmation without changing the active workspace. */
export async function GET(request: NextRequest) {
  const result = await authorize(request, "read-only");
  if (result.response) return result.response;

  // This action is a fixed route with URLSearchParams-encoded values.
  const formAction = result.path.replaceAll("&", "&amp;");
  const confirmation =
    result.target.audience === "team"
      ? "Open agency inbox"
      : "Open client portal";
  const action =
    result.target.audience === "team" ? "Open inbox" : "Open portal";
  return new NextResponse(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${confirmation}</title>
<style>
  html { color-scheme: light dark; }
  body { font: 1rem system-ui, sans-serif; margin: 0; min-height: 100dvh; display: grid; place-items: center; }
  main { max-width: 24rem; margin: 1rem; padding: 1.5rem; border: 1px solid GrayText; border-radius: 10px; }
  h1 { font-size: 1.25rem; margin-top: 0; }
  p { line-height: 1.5; }
  button { font: inherit; padding: .5rem .75rem; border-radius: 6px; cursor: pointer; }
</style>
<main>
  <h1>${confirmation}</h1>
  <p>Continue to the workspace for this notification.</p>
  <form method="post" action="${formAction}">
    <button type="submit">${action}</button>
  </form>
</main>
</html>`,
    { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}

/** Supply the confirmation response headers without a body or workspace change. */
export async function HEAD(request: NextRequest) {
  const response = await GET(request);
  return new NextResponse(null, {
    status: response.status,
    headers: response.headers,
  });
}

/** Open the current portal only after an explicit first-party confirmation. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return new NextResponse("Invalid request origin.", {
      status: 403,
      headers,
    });
  }

  const result = await authorize(request);
  if (result.response) return result.response;

  const { orgId, destination } = result.target;
  const host =
    result.target.audience === "client" ? await getPortalHost(orgId) : null;
  if (host)
    return NextResponse.redirect(`https://${host}${destination}`, {
      status: 303,
      headers,
    });

  await setActiveOrg(orgId);
  return NextResponse.redirect(getAppUrl(destination), {
    status: 303,
    headers,
  });
}
