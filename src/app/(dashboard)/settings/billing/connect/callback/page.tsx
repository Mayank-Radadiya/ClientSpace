import { redirect } from "next/navigation";
import { ConnectReturn } from "@/features/billing/components/ConnectReturn";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Stripe setup status" };

/** Shows the current Connect status after Stripe returns the billing administrator. */
export default async function ConnectCallbackPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/dashboard");

  return <ConnectReturn />;
}
