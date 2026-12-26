import Link from "next/link";
import { redirect } from "next/navigation";
import { AgencyDigests } from "@/features/status-digests/components/AgencyDigests";
import { requireDigestWorkspace } from "@/features/status-digests/server/access";
import { previousDigestWeek } from "@/features/status-digests/server/weekly";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Status digests" };

export default async function AgencyDigestsPage() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (ctx.role === "client") redirect("/portal/digests");

  let scope: string;
  try {
    scope = requireDigestWorkspace(ctx, "team");
  } catch {
    return (
      <section className="space-y-2 p-5">
        <h1 className="text-2xl font-semibold">Status digests</h1>
        <p className="text-muted-foreground text-sm">
          Select a workspace to view its status digests.
        </p>
        <Link
          href="/switch-org"
          className="text-primary text-sm underline focus-visible:ring-2"
        >
          Choose a workspace
        </Link>
      </section>
    );
  }

  return (
    <AgencyDigests
      key={scope}
      scope={scope}
      period={previousDigestWeek(new Date())}
      canPublish={ctx.role === "owner" || ctx.role === "admin"}
    />
  );
}
