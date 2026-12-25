import { redirect } from "next/navigation";
import { ConnectReturn } from "@/features/billing/components/ConnectReturn";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Refresh Stripe setup" };

/** Lets an authorized billing administrator resume expired Stripe onboarding. */
export default async function ConnectRefreshPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/dashboard");

  return <ConnectReturn refresh />;
}
