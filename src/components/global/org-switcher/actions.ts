"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createTRPCContext } from "@/lib/trpc/init";
import { setActiveOrg } from "@/lib/auth/orgSwitcher";
import { canOpenWorkspace } from "@/lib/auth/portal-destination";

const selection = z.object({
  orgId: z.uuid(),
  destination: z.literal("/analytics/pulse").optional(),
});

/** Select a workspace the user belongs to and open its requested view. */
export async function switchOrgAction(
  orgId: string,
  destination?: "/analytics/pulse",
) {
  const parsed = selection.safeParse({ orgId, destination });
  if (!parsed.success) throw new Error("Invalid workspace selection");

  const ctx = await createTRPCContext();

  if (!ctx) {
    throw new Error("Unauthorized");
  }

  const targetOrg = ctx.availableOrgs.find(
    (org) => org.orgId === parsed.data.orgId,
  );

  if (
    !targetOrg ||
    (parsed.data.destination && !canOpenWorkspace("team", targetOrg.role))
  ) {
    throw new Error("You do not have access to this organization");
  }

  // Set the active org cookie
  await setActiveOrg(targetOrg.orgId);

  // Revalidate all paths to force re-fetch with new org context
  revalidatePath("/", "layout");

  // Redirect based on role in the target org
  if (targetOrg.role === "client") {
    redirect("/portal");
  } else {
    redirect(parsed.data.destination ?? "/dashboard");
  }
}
