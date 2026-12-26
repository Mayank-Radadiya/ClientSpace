import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getOrgMemberships } from "@/lib/auth/getOrgMemberships";
import { CreateOrganizationForm } from "@/features/onboarding/components/CreateOrgForm";

export const metadata = {
  title: "Create your workspace",
};

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const memberships = await getOrgMemberships(user.id);
  if (memberships?.length) {
    redirect("/dashboard");
  }

  return (
    <main className="flex w-full items-center justify-center p-4">
      <CreateOrganizationForm />
    </main>
  );
}
