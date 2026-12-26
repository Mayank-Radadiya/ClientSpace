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
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Onboarding checklist</h1>
        <p role="alert">Sign in again to open your workspace checklist.</p>
        <Link className="underline" href="/login?next=%2Fportal%2Fonboarding">
          Sign in
        </Link>
      </section>
    );
  }
  return (
    <OnboardingChecklist
      key={`${ctx.orgId}:${ctx.userId}`}
      view={{ orgId: ctx.orgId, userId: ctx.userId }}
    />
  );
}
