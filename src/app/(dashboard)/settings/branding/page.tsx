import { WorkspaceAccessDenied } from "@/app/(dashboard)/_components/WorkspaceAccessDenied";
import { canManageWorkspace } from "@/lib/auth/workspace-capabilities";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { getSessionContext } from "@/lib/auth/session";
import { withRLS } from "@/db/createDrizzleClient";
import { organizations } from "@/db/schema";
import { BrandingSettings } from "@/features/settings/components/BrandingSettings";

export const metadata: Metadata = {
  title: "Branding — Settings",
  description:
    "Customize your agency logo, colors, and email domain for the client portal.",
};

export default async function BrandingPage() {
  const ctx = await getSessionContext();
  if (!ctx) {
    redirect("/login");
  }

  if (!canManageWorkspace(ctx.role)) {
    return <WorkspaceAccessDenied action="manage branding" />;
  }

  const org = await withRLS(
    { userId: ctx.userId, orgId: ctx.orgId },
    async (tx) => {
      return tx.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: {
          name: true,
          plan: true,
          brandName: true,
          logoUrl: true,
          logoMarkUrl: true,
          faviconUrl: true,
          accentColor: true,
          accentColorDark: true,
          poweredByHidden: true,
          customEmailFromName: true,
          customEmailDomain: true,
          customEmailVerified: true,
        },
      });
    },
  );

  if (!org) {
    redirect("/login");
  }

  return (
    <div className="space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Branding
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Customize your agency&apos;s brand for the client portal. Changes are
          applied immediately when clients refresh their portal.
        </p>
      </header>

      <BrandingSettings
        org={{
          name: org.name,
          plan: org.plan,
          brandName: org.brandName ?? null,
          logoUrl: org.logoUrl ?? null,
          logoMarkUrl: org.logoMarkUrl ?? null,
          faviconUrl: org.faviconUrl ?? null,
          accentColor: org.accentColor ?? null,
          accentColorDark: org.accentColorDark ?? null,
          poweredByHidden: org.poweredByHidden,
          customEmailFromName: org.customEmailFromName ?? null,
          customEmailDomain: org.customEmailDomain ?? null,
          customEmailVerified: org.customEmailVerified,
        }}
        orgId={ctx.orgId}
      />
    </div>
  );
}
