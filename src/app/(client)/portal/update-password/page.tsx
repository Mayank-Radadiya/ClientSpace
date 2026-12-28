import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UpdatePasswordForm } from "@/features/auth/components/UpdatePasswordForm";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Update password" };

export default async function PortalUpdatePasswordPage() {
  const session = await getSessionContext();
  if (!session || session.role !== "client") {
    redirect("/login?next=/portal/update-password");
  }
  return (
    <div className="mx-auto w-full max-w-md">
      <UpdatePasswordForm />
    </div>
  );
}
