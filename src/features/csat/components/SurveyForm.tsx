"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";

const notices = {
  unavailable: [
    "Survey unavailable",
    "Ask your project team for a new survey link.",
  ],
  expired: ["Survey expired", "Ask your project team for a new survey link."],
  "already-submitted": [
    "Survey already submitted",
    "Your feedback has already been recorded.",
  ],
  submitted: [
    "Thank you for your feedback",
    "Your response has been recorded.",
  ],
  "rate-limited": ["Too many attempts", "Wait a few minutes, then try again."],
} as const;

export type SurveyFormState =
  | keyof typeof notices
  | "ready"
  | "invalid-input"
  | "retry";

export function SurveyNotice({ status }: { status: keyof typeof notices }) {
  const [title, message] = notices[status];
  return (
    <div role="status" className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground text-sm">{message}</p>
    </div>
  );
}

export function SurveyForm({
  action,
}: {
  action: (
    previous: SurveyFormState,
    data: FormData,
  ) => Promise<SurveyFormState>;
}) {
  const [state, formAction, pending] = useActionState(action, "ready");
  const [score, setScore] = useState("");
  const [comment, setComment] = useState("");

  if (
    state === "unavailable" ||
    state === "expired" ||
    state === "already-submitted" ||
    state === "submitted"
  ) {
    return <SurveyNotice status={state} />;
  }

  const error =
    state === "invalid-input"
      ? "Choose a rating and keep feedback to 1,000 characters."
      : state === "retry"
        ? "Your response could not be sent. Try again."
        : state === "rate-limited"
          ? notices["rate-limited"][1]
          : null;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        How was your project experience?
      </h1>
      <form action={formAction} className="mt-6 space-y-5">
        <fieldset disabled={pending} className="space-y-2">
          <legend className="mb-2 text-sm font-medium">
            Overall satisfaction
          </legend>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((rating) => (
              <label className="relative cursor-pointer" key={rating}>
                <input
                  className="peer sr-only"
                  type="radio"
                  name="score"
                  value={rating}
                  checked={score === String(rating)}
                  onChange={(event) => setScore(event.target.value)}
                  aria-describedby="rating-scale"
                  required
                />
                <span className="border-input peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-ring grid min-h-11 place-items-center rounded-md border text-sm font-medium tabular-nums peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2">
                  {rating}
                </span>
              </label>
            ))}
          </div>
          <p
            id="rating-scale"
            className="text-muted-foreground flex justify-between gap-2 text-xs"
          >
            <span>1 · Very dissatisfied</span>
            <span>5 · Very satisfied</span>
          </p>
        </fieldset>
        <div className="space-y-2">
          <label htmlFor="feedback" className="block text-sm font-medium">
            Feedback{" "}
            <span className="text-muted-foreground font-normal">
              (optional)
            </span>
          </label>
          <textarea
            className="border-input bg-background focus-visible:ring-ring min-h-24 w-full rounded-md border p-3 text-sm focus-visible:ring-2"
            id="feedback"
            name="comment"
            maxLength={1000}
            aria-describedby="feedback-limit"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            disabled={pending}
          />
          <p id="feedback-limit" className="text-muted-foreground text-xs">
            Up to 1,000 characters
          </p>
        </div>
        <div>
          {error && (
            <p role="alert" className="text-destructive mb-2 text-sm">
              {error}
            </p>
          )}
          <Button
            type="submit"
            disabled={pending}
            className="min-h-11 w-full sm:w-auto"
          >
            {pending ? "Sending feedback…" : "Submit feedback"}
          </Button>
        </div>
      </form>
    </>
  );
}
