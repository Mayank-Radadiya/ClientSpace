import Link from "next/link";
import { redirect } from "next/navigation";
import { OnboardingChecklist } from "@/features/project-templates/components/OnboardingChecklist";
import { hasSelectedWorkspace } from "@/features/project-templates/server/workspace";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Onboarding checklist" };

export default async function PortalOnboardingPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login?next=%2Fportal%2Fonboarding");
  if (ctx.role !== "client") redirect("/dashboard");
  if (!hasSelectedWorkspace(ctx)) {
    return (
      <div className="max-w-4xl space-y-6">
        <header className="border-border border-b pb-5">
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            Onboarding checklist
          </h1>
        </header>
        <section className="bg-card border-border space-y-3 rounded-xl border p-5 text-sm shadow-(--shadow-panel)">
          <p role="alert" className="text-foreground">
            Sign in again to open your workspace checklist.
          </p>
          <Link
            className="portal-accent-text inline-block font-medium"
            href="/login?next=%2Fportal%2Fonboarding"
          >
            Sign in
          </Link>
        </section>
      </div>
    );
  }
  return (
    <OnboardingChecklist
      key={`${ctx.orgId}:${ctx.userId}`}
      view={{ orgId: ctx.orgId, userId: ctx.userId }}
    />
  );
}
