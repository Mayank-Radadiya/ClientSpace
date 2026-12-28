import { cache } from "react";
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
import { TRPCProvider } from "@/trpc/provider";
import { GlobalRealtimeProvider } from "@/app/_components/GlobalRealtimeProvider";
import "./portal.css";

export const dynamic = "force-dynamic";

// Share the existing, permission-checked lookup between the icon and visible branding.
const portalBranding = cache(async () => {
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

  return { org, client, session };
});

/** Override the inherited icon only when this portal has a custom favicon. */
export async function generateMetadata(): Promise<Metadata> {
  const customDomain = (await headers()).get("x-custom-domain");
  const { org } = await portalBranding();
  return {
    ...(customDomain && {
      alternates: { canonical: `https://${customDomain}` },
    }),
    ...(org.faviconUrl && { icons: { icon: org.faviconUrl } }),
  };
}

export default async function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const customDomain = (await headers()).get("x-custom-domain");
  const { org, client, session } = await portalBranding();
  const effectiveBrandName = org.brandName ?? org.name;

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
    <TRPCProvider
      scope={{
        userId: session.userId,
        orgId: session.orgId,
        role: session.role,
      }}
    >
      <GlobalRealtimeProvider orgId={client.orgId}>
        <PortalThemeProvider theme={theme}>
          <ClientHeader
            orgName={effectiveBrandName}
            orgLogoUrl={org.logoUrl ?? undefined}
            clientName={client.contactName ?? client.email}
          />
          <div className="flex min-w-0 flex-1">
            <PortalSidebar
              orgName={effectiveBrandName}
              logoMarkUrl={org.logoMarkUrl}
            />
            <main className="min-h-0 min-w-0 flex-1 space-y-8 px-4 py-6 md:px-6 lg:px-8">
              {children}
            </main>
          </div>

          {showPoweredBy ? (
            <footer className="bg-sidebar text-muted-foreground border-t px-4 py-6 text-center text-xs">
              <a
                href={new URL("/?ref=powered-by", getAppOrigin()).href}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-control hover:text-foreground focus-visible:ring-ring focus-visible:ring-offset-sidebar rounded-xs underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                Powered by ClientSpace
              </a>
            </footer>
          ) : null}
        </PortalThemeProvider>
      </GlobalRealtimeProvider>
    </TRPCProvider>
  );
}
