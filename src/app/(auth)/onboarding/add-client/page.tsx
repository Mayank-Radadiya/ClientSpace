import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  getOnboardingWorkspace,
  onboardingWorkspaceIdSchema,
  workspaceLookupError,
} from "@/features/onboarding/server/queries";
import { AddClientForm } from "@/features/onboarding/components/AddClientForm";

export const metadata = {
  title: "Add your first client",
};

export default async function AddClientPage({
  searchParams,
}: {
  searchParams: Promise<{ orgId?: string | string[] }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const params = await searchParams;
  const selection = onboardingWorkspaceIdSchema
    .optional()
    .safeParse(params.orgId);
  const selectedOrgId = selection.data;
  const workspace = selection.success
    ? await getOnboardingWorkspace(user.id, selectedOrgId)
    : { status: "changed" as const };

  if (workspace.status === "changed") {
    return (
      <main className="bg-card w-full space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          Workspace selection changed
        </h1>
        <p className="text-muted-foreground text-sm">
          To add a client to your selected workspace, open the client list from
          your dashboard.
        </p>
        <Link
          className="text-link text-sm underline underline-offset-4"
          href="/dashboard"
        >
          Go to dashboard
        </Link>
      </main>
    );
  }
  if (workspace.status === "unavailable") {
    return (
      <main className="bg-card w-full space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          Workspace unavailable
        </h1>
        <p className="text-muted-foreground text-sm">{workspaceLookupError}</p>
        <a
          className="text-link text-sm underline underline-offset-4"
          href={
            selectedOrgId
              ? `/onboarding/add-client?${new URLSearchParams({ orgId: selectedOrgId })}`
              : "/onboarding/add-client"
          }
        >
          Try again
        </a>
      </main>
    );
  }
  if (workspace.status !== "ready") redirect("/onboarding");

  return (
    <main className="flex w-full justify-center">
      <AddClientForm orgId={workspace.orgId} workspaceName={workspace.name} />
    </main>
  );
}
