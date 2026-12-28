"use client";

import { useActionState, useState } from "react";
import { AlertCircle, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import {
  resendOtpAction,
  verifyOtpAction,
} from "@/features/auth/server/actions";

interface VerifyOtpFormProps {
  email: string;
  type: "signup" | "recovery";
}

const slotClass = "h-11 w-7.5 text-base font-mono tabular-nums sm:w-9";

export default function VerifyOtpForm({ email, type }: VerifyOtpFormProps) {
  const [state, action, isPending] = useActionState(verifyOtpAction, {});
  const [resendState, resendAction, isResending] = useActionState(
    resendOtpAction,
    {},
  );
  const [otp, setOtp] = useState("");
  const heading =
    type === "recovery" ? "Reset your password" : "Verify your account";
  const tokenError = state.fieldErrors?.token?.[0];
  const verifyErrors = [
    state.error,
    state.fieldErrors?.email?.[0],
    state.fieldErrors?.type?.[0],
    tokenError,
  ].filter(Boolean);
  const resendErrors = [
    resendState.error,
    resendState.fieldErrors?.email?.[0],
    resendState.fieldErrors?.type?.[0],
  ].filter(Boolean);

  return (
    <section className="bg-card text-card-foreground w-full rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
      <header className="space-y-2 text-center">
        <span className="bg-accent-blue-soft text-accent-blue mx-auto mb-4 grid size-11 place-items-center rounded-lg">
          <KeyRound aria-hidden className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{heading}</h1>
        <p className="text-muted-foreground text-sm leading-relaxed wrap-anywhere">
          We sent an 8-digit code to{" "}
          <strong className="text-foreground font-medium">{email}</strong>.
        </p>
      </header>

      <form action={action} aria-busy={isPending} className="mt-6 space-y-4">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="token" value={otp} />
        <div className="flex flex-col items-center gap-2">
          <Label htmlFor="verification-code" className="text-xs font-medium">
            Verification code
          </Label>
          <InputOTP
            id="verification-code"
            maxLength={8}
            value={otp}
            onChange={setOtp}
            aria-invalid={!!(state.error || tokenError)}
            aria-describedby={
              verifyErrors.length ? "verification-error" : undefined
            }
          >
            <InputOTPGroup>
              {[0, 1, 2, 3].map((index) => (
                <InputOTPSlot key={index} index={index} className={slotClass} />
              ))}
            </InputOTPGroup>
            <InputOTPSeparator />
            <InputOTPGroup>
              {[4, 5, 6, 7].map((index) => (
                <InputOTPSlot key={index} index={index} className={slotClass} />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>
        {verifyErrors.length > 0 && (
          <div
            id="verification-error"
            role="alert"
            className="text-destructive flex items-start gap-2 text-sm"
          >
            <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
            <div>
              {[...new Set(verifyErrors)].map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          </div>
        )}
        <Button
          type="submit"
          disabled={isPending || otp.length !== 8}
          className="h-11 w-full"
        >
          {isPending && (
            <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
          )}
          {isPending ? "Verifying…" : "Verify code"}
        </Button>
      </form>

      <form
        action={resendAction}
        aria-busy={isResending}
        className="text-muted-foreground mt-5 border-t pt-3 text-center text-sm"
      >
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="type" value={type} />
        <span>Didn&apos;t receive it? </span>
        <Button
          type="submit"
          variant="link"
          disabled={isResending}
          className="min-h-8 px-1 pointer-coarse:min-h-11"
        >
          {isResending ? "Resending…" : "Resend code"}
        </Button>
        {resendErrors.length > 0 && (
          <div role="alert" className="text-destructive mt-2 text-sm">
            {[...new Set(resendErrors)].map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        )}
        {resendState.success && (
          <p role="status" className="text-success mt-2 text-sm">
            A new code was sent.
          </p>
        )}
      </form>
    </section>
  );
}
