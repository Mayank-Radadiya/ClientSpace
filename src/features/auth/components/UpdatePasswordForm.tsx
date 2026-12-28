"use client";

import { useActionState } from "react";
import Link from "next/link";
import { updatePasswordAction } from "../server/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  KeyRound,
  Loader,
  Lock,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { PasswordField } from "./PasswordField";

export function UpdatePasswordForm() {
  const [state, formAction, pending] = useActionState(updatePasswordAction, {});

  return (
    <section className="bg-card text-card-foreground w-full rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
      <div className="flex flex-col items-center">
        <header className="w-full space-y-2 text-center">
          <span className="bg-accent-blue-soft text-accent-blue mx-auto mb-4 grid size-11 place-items-center rounded-lg">
            <KeyRound aria-hidden className="size-5" />
          </span>
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            Update password
          </h1>
          <p className="text-muted-foreground mx-auto max-w-[280px] text-sm leading-relaxed">
            {state.success
              ? "You can continue to your account."
              : "Enter your new password below to secure your account."}
          </p>
        </header>
        <div className="mt-6 w-full">
          {state.success ? (
            <div className="space-y-4">
              <p
                role="status"
                className="bg-success-soft text-success border-success/25 flex items-center gap-2.5 rounded-md border p-3 text-sm"
              >
                <CheckCircle2 aria-hidden className="size-5 shrink-0" />
                Password updated successfully!
              </p>
              <Button asChild className="h-11 w-full">
                <Link href="/dashboard">Continue to dashboard</Link>
              </Button>
            </div>
          ) : (
            <form action={formAction} aria-busy={pending} className="space-y-5">
              <div className="space-y-1.5">
                <Label
                  htmlFor="password"
                  className="text-foreground text-xs font-medium"
                >
                  New Password
                </Label>
                <PasswordField
                  id="password"
                  aria-invalid={!!state?.fieldErrors?.password}
                  aria-describedby={
                    state?.fieldErrors?.password ? "password-error" : undefined
                  }
                  name="password"
                  autoComplete="new-password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  required
                />
                {state?.fieldErrors?.password && (
                  <p
                    id="password-error"
                    role="alert"
                    className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <AlertCircle className="h-3.5 w-3.5" />
                    {state.fieldErrors.password[0]}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="confirmPassword"
                  className="text-foreground text-xs font-medium"
                >
                  Confirm Password
                </Label>
                <PasswordField
                  id="confirmPassword"
                  aria-invalid={!!state?.fieldErrors?.confirmPassword}
                  aria-describedby={
                    state?.fieldErrors?.confirmPassword
                      ? "confirm-password-error"
                      : undefined
                  }
                  name="confirmPassword"
                  autoComplete="new-password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  required
                />
                {state?.fieldErrors?.confirmPassword && (
                  <p
                    id="confirm-password-error"
                    role="alert"
                    className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <AlertCircle className="h-3.5 w-3.5" />
                    {state.fieldErrors.confirmPassword[0]}
                  </p>
                )}
              </div>

              <Button type="submit" disabled={pending} className="h-11 w-full">
                {pending ? (
                  <>
                    <Loader className="mr-2 size-4 motion-safe:animate-spin" />
                    Updating password...
                  </>
                ) : (
                  "Update password"
                )}
              </Button>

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
            </form>
          )}

          {!state.success && (
            <div className="mt-5 flex w-full flex-col items-center border-t pt-3">
              <Link
                href="/login"
                className="text-link group inline-flex min-h-8 items-center justify-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
              >
                <ArrowLeft className="transition-control h-4 w-4 motion-safe:group-hover:-translate-x-0.5" />
                <span>Back to login</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
