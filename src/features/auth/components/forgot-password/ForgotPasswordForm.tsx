"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { resetPasswordAction } from "../../server/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft,
  KeyRound,
  Loader,
  Mail,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";

type ResetPasswordActionState = {
  error?: string;
  success?: boolean;
  fieldErrors?: {
    email?: string[];
  };
};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending} className="h-11 w-full">
      {pending ? (
        <>
          <Loader className="mr-2 size-4 motion-safe:animate-spin" />
          Sending reset link...
        </>
      ) : (
        "Send reset link"
      )}
    </Button>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(
    resetPasswordAction as (
      ...args: unknown[]
    ) => Promise<ResetPasswordActionState>,
    {} as ResetPasswordActionState,
  );

  return (
    <section className="bg-card text-card-foreground w-full rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
      <div className="flex flex-col items-center">
        <header className="w-full space-y-2 text-center">
          <span className="bg-accent-blue-soft text-accent-blue mx-auto mb-4 grid size-11 place-items-center rounded-lg">
            <KeyRound aria-hidden className="size-5" />
          </span>
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            Reset password
          </h1>
          <p className="text-muted-foreground mx-auto max-w-[280px] text-sm leading-relaxed">
            Enter your email and we will send you a secure link to reset it.
          </p>
        </header>
        <div className="mt-6 w-full">
          <form action={formAction} className="space-y-5">
            <div className="space-y-1.5">
              <Label
                htmlFor="email"
                className="text-foreground text-xs font-medium"
              >
                Email address
              </Label>
              <div className="relative flex items-center justify-between">
                <div className="text-muted-foreground pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3">
                  <Mail className="h-4 w-4" />
                </div>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="name@company.com"
                  required
                  className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
                  aria-invalid={!!state?.fieldErrors?.email}
                  aria-describedby={
                    state?.fieldErrors?.email ? "email-error" : undefined
                  }
                />
              </div>
              {state?.fieldErrors?.email && (
                <p
                  id="email-error"
                  role="alert"
                  className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  {state.fieldErrors.email[0]}
                </p>
              )}
            </div>

            <SubmitButton />

            {state?.error && (
              <div>
                <Alert
                  variant="error"
                  className="border-destructive/25 bg-danger-soft text-destructive flex items-center gap-2 rounded-md"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{state.error}</span>
                </Alert>
              </div>
            )}

            {state?.success && (
              <div
                role="status"
                className="bg-success-soft text-success motion-safe:animate-in motion-safe:fade-in border-success/25 flex items-center gap-2.5 rounded-md border p-3 text-sm duration-(--duration-base)"
              >
                <CheckCircle2 aria-hidden className="size-5 shrink-0" />
                <span>Check your email for the reset link!</span>
              </div>
            )}
          </form>

          {/* Action Buttons */}
          <div className="mt-5 flex w-full flex-col items-center border-t pt-3">
            <Link
              href="/login"
              className="text-link group inline-flex min-h-8 items-center justify-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              <ArrowLeft className="transition-control h-4 w-4 motion-safe:group-hover:-translate-x-0.5" />
              <span>Back to login</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default ForgotPasswordForm;
