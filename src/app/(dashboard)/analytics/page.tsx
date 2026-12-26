// src/app/(dashboard)/analytics/page.tsx
// Analytics dashboard page.

import { createTRPCContext } from "@/lib/trpc/init";
import { redirect } from "next/navigation";
import Link from "next/link";
import { isSurveyTeamRole } from "@/features/csat/server/send-survey";
import { AnalyticsPageClient } from "./_components/AnalyticsPageClient";

// FIX: Analytics page was completely missing — no route existed for viewing analytics

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const ctx = await createTRPCContext();
  if (!ctx || !ctx.orgId) redirect("/onboarding");

  return (
    <AnalyticsPageClient
      pulseLink={
        isSurveyTeamRole(ctx.role) && (
          <Link
            href="/analytics/pulse"
            className="border-input bg-background hover:bg-accent focus-visible:ring-ring inline-flex min-h-10 items-center rounded-md border px-3 text-sm font-medium focus-visible:ring-2"
          >
            Client pulse
          </Link>
        )
      }
    />
  );
}
