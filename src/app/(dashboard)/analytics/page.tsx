// src/app/(dashboard)/analytics/page.tsx
// Analytics dashboard page.

import { createTRPCContext } from "@/lib/trpc/init";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { MessageSquareText } from "lucide-react";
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
          <Button asChild variant="outline" className="border-control">
            <Link href="/analytics/pulse">
              <MessageSquareText className="text-link" />
              Client pulse
            </Link>
          </Button>
        )
      }
    />
  );
}
