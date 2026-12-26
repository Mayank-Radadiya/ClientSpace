"use server";

import { headers } from "next/headers";
import {
  allowSurveyRequest,
  surveyRequestSource,
} from "@/features/csat/server/rate-limit";
import { submitSurvey } from "@/features/csat/server/public-survey";
import type { SurveyFormState } from "@/features/csat/components/SurveyForm";

/** Enforce the public write quota and submit the form under the signed link. */
export async function submitSurveyAction(
  token: string,
  _previous: SurveyFormState,
  formData: FormData,
): Promise<SurveyFormState> {
  if (
    !(await allowSurveyRequest("submit", surveyRequestSource(await headers())))
  ) {
    return "rate-limited";
  }

  try {
    return await submitSurvey(token, {
      score: formData.get("score"),
      comment: formData.get("comment") ?? undefined,
    });
  } catch {
    return "retry";
  }
}
