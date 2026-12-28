import { WorkspaceAccessDenied } from "@/app/(dashboard)/_components/WorkspaceAccessDenied";
import { canManageWorkspace } from "@/lib/auth/workspace-capabilities";
// src/app/(dashboard)/settings/domain/page.tsx
// Custom domain settings page — agency white-label portal configuration.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getSessionContext } from "@/lib/auth/session";
import { withRLS } from "@/db/createDrizzleClient";
import { organizations } from "@/db/schema";
import { CustomDomainSettings } from "@/features/organizations/components/CustomDomainSettings";

export const metadata: Metadata = {
  title: "Custom Domain — Settings — ClientSpace",
  description:
    "Connect your own domain to white-label the client portal for your agency.",
};

export const dynamic = "force-dynamic";

export default async function DomainSettingsPage() {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  if (!canManageWorkspace(session.role)) {
    return <WorkspaceAccessDenied action="manage custom domains" />;
  }

  const org = await withRLS(session, async (tx) => {
    return tx.query.organizations.findFirst({
      where: eq(organizations.id, session.orgId),
      columns: {
        plan: true,
        customDomain: true,
        customDomainVerified: true,
        customDomainStatus: true,
        customDomainError: true,
        customDomainVerifiedAt: true,
      },
    });
  });

  if (!org) {
    redirect("/dashboard");
  }

  return (
    <div className="max-w-3xl space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Custom domain
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage the address of your client portal and the domain you send email
          from.
        </p>
      </header>

      <CustomDomainSettings key={session.orgId} initialSettings={org} />
    </div>
  );
}
