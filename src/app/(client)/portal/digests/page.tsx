import { redirect } from "next/navigation";
import { ClientDigests } from "@/features/status-digests/components/ClientDigests";
import { digestId } from "@/features/status-digests/schemas";
import { requireDigestWorkspace } from "@/features/status-digests/server/access";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Project status digests" };

export default async function PortalDigestsPage({
  searchParams,
}: {
  searchParams: Promise<{ digest?: string | string[] }>;
}) {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login?next=%2Fportal%2Fdigests");
  if (ctx.role !== "client") redirect("/dashboard");

  let scope: string;
  try {
    scope = requireDigestWorkspace(ctx, "client");
  } catch {
    return (
      <section className="space-y-2">
        <h1 className="text-2xl font-semibold">Project status digests</h1>
        <p className="text-muted-foreground text-sm">
          Choose your workspace from the workspace switcher to view its digests.
        </p>
      </section>
    );
  }

  const selected = digestId.safeParse((await searchParams).digest).data;
  return (
    <ClientDigests
      key={`${scope}/${selected ?? "all"}`}
      scope={scope}
      initialDigest={selected}
    />
  );
}
