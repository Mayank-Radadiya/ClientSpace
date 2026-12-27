import {
  hasRedisRateLimitConfig,
  usesLocalRateLimitFallback,
} from "@/lib/rate-limit-availability";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSurveyStatus } from "@/features/csat/server/public-survey";
import {
  allowSurveyRequest,
  surveyRequestSource,
} from "@/features/csat/server/rate-limit";
import {
  SurveyForm,
  SurveyNotice,
} from "@/features/csat/components/SurveyForm";
import { submitSurveyAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Project survey",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function getPageState(token: string) {
  if (
    !(await allowSurveyRequest("view", surveyRequestSource(await headers())))
  ) {
    return hasRedisRateLimitConfig() || usesLocalRateLimitFallback()
      ? "rate-limited"
      : "unavailable";
  }

  try {
    return await getSurveyStatus(token);
  } catch {
    return "unavailable";
  }
}

export default async function SurveyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const state = await getPageState(token);

  return (
    <main className="bg-background text-foreground mx-auto flex min-h-svh max-w-lg flex-col justify-center px-4 py-10 sm:px-8">
      <div className="border-border bg-card rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
        {state === "ready" ? (
          <SurveyForm action={submitSurveyAction.bind(null, token)} />
        ) : (
          <SurveyNotice status={state} />
        )}
      </div>
    </main>
  );
}
