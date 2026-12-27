import { redirect } from "next/navigation";
import { createTRPCContext } from "@/lib/trpc/init";
import { getUser } from "@/lib/auth/getUser";
import { OrgSwitcherGrid } from "@/components/global/org-switcher/OrgSwitcherGrid";

export const metadata = { title: "Switch Organization" };

export default async function SwitchOrgPage() {
  const user = await getUser();

  if (!user) {
    redirect("/login");
  }

  const ctx = await createTRPCContext();

  if (!ctx) {
    redirect("/onboarding");
  }

  // If user only has one org, redirect to appropriate dashboard
  if (ctx.availableOrgs.length === 1) {
    if (ctx.role === "client") {
      redirect("/portal");
    } else {
      redirect("/dashboard");
    }
  }

  return (
    <div className="bg-background text-foreground min-h-full w-full">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 md:px-8 md:py-10">
        <header className="border-border mb-8 border-b pb-5">
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            Switch organization
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Select a workspace to manage its projects, clients, and invoices.
          </p>
        </header>

        <OrgSwitcherGrid
          organizations={ctx.availableOrgs}
          currentOrgId={ctx.orgId}
        />
      </div>
    </div>
  );
}
