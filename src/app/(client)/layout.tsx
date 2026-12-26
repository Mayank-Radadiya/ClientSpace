import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getSessionContext } from "@/lib/auth/session";
import { getAppOrigin } from "@/lib/app-url";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, organizations } from "@/db/schema";
import { ClientHeader } from "@/features/portal/components/ClientHeader";
import { PortalSidebar } from "@/features/portal/components/PortalSidebar";
import { PortalThemeProvider } from "@/features/portal/components/PortalThemeProvider";
import { GlobalRealtimeProvider } from "@/app/_components/GlobalRealtimeProvider";
import "./portal.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const customDomain = (await headers()).get("x-custom-domain");
  return customDomain
    ? { alternates: { canonical: `https://${customDomain}` } }
    : {};
}

export default async function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const customDomain = requestHeaders.get("x-custom-domain");
  const session = await getSessionContext();
  if (!session) redirect("/login");
  if (session.role !== "client") redirect("/dashboard");

  const client = await withRLS(session, (tx) =>
    tx.query.clients.findFirst({
      where: and(
        eq(clients.userId, session.userId),
        eq(clients.orgId, session.orgId),
        eq(clients.status, "active"),
      ),
      columns: { id: true, orgId: true, contactName: true, email: true },
    }),
  );

  if (!client) notFound();

  // Fetch all white-label branding columns server-side to prevent FOUC.
  // This data is passed as a prop to PortalThemeProvider (not fetched client-side).
  const org = await withRLS(session, async (tx) => {
    return tx.query.organizations.findFirst({
      where: eq(organizations.id, client.orgId),
      columns: {
        name: true,
        plan: true,
        logoUrl: true,
        logoMarkUrl: true,
        accentColor: true,
        accentColorDark: true,
        brandName: true,
        faviconUrl: true,
        poweredByHidden: true,
      },
    });
  });

  if (!org) {
    redirect("/login");
  }

  const effectiveBrandName = org.brandName ?? org.name;

  // SSR inline style: inject accent color on first paint to prevent FOUC.
  // PortalThemeProvider will also inject the full computed palette client-side.
  const ssrAccentStyle: CSSProperties = org.accentColor
    ? ({
        "--portal-accent": org.accentColor,
        "--portal-accent-dark": org.accentColorDark ?? undefined,
      } as CSSProperties)
    : {};

  const theme = {
    accentColor: org.accentColor ?? null,
    accentColorDark: org.accentColorDark ?? null,
    logoUrl: org.logoUrl ?? null,
    logoMarkUrl: org.logoMarkUrl ?? null,
    brandName: effectiveBrandName,
    poweredByHidden: org.poweredByHidden,
    faviconUrl: org.faviconUrl ?? null,
  };

  // Show "Powered by ClientSpace" only on starter plan, not hidden, and NOT on custom domains
  const showPoweredBy =
    !org.poweredByHidden && org.plan === "starter" && !customDomain;

  return (
    <GlobalRealtimeProvider orgId={client.orgId}>
      <PortalThemeProvider theme={theme}>
        <div
          className="bg-background flex min-h-screen flex-col"
          style={ssrAccentStyle}
        >
          <ClientHeader
            orgName={effectiveBrandName}
            orgLogoUrl={org.logoUrl ?? undefined}
            clientName={client.contactName ?? client.email}
          />
          <div className="flex flex-1">
            <PortalSidebar />
            <main className="min-h-0 flex-1 space-y-8 px-4 py-8 md:px-6 lg:px-8">
              {children}
            </main>
          </div>

          {showPoweredBy ? (
            <footer className="text-muted-foreground py-6 text-center text-xs">
              <a
                href={new URL("/?ref=powered-by", getAppOrigin()).href}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                Powered by ClientSpace
              </a>
            </footer>
          ) : null}
        </div>
      </PortalThemeProvider>
    </GlobalRealtimeProvider>
  );
}
