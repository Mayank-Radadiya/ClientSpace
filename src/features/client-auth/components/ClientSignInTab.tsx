"use client";

import { Lock, Mail } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useFormStatus } from "react-dom";
import type { InvitationWithDetails } from "@/features/clients/server/queries";

type ClientSignInTabProps = {
  invitation: InvitationWithDetails;
  token: string;
  fieldErrors?: Partial<Record<string, string[]>>;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-11 w-full" disabled={pending}>
      {pending ? "Signing in..." : "Sign In & Accept"}
    </Button>
  );
}

export function ClientSignInTab({
  invitation,
  token,
  fieldErrors,
}: ClientSignInTabProps) {
  return (
    <div className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="email" value={invitation.email} />

      {/* Email (read-only) */}
      <div className="space-y-1.5">
        <Label
          htmlFor="signin-email"
          className="text-foreground text-xs font-medium"
        >
          Email address
        </Label>
        <div className="group relative">
          <Mail
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
          />
          <Input
            id="signin-email"
            type="email"
            value={invitation.email}
            readOnly
            disabled
            className="bg-muted/60 border-border h-11 cursor-not-allowed [&>input]:h-full [&>input]:pl-10"
          />
        </div>
        <p className="text-muted-foreground px-1 text-xs">
          This email is locked to your invitation
        </p>
      </div>

      {/* Password */}
      <div className="space-y-1.5">
        <Label
          htmlFor="signin-password"
          className="text-foreground text-xs font-medium"
        >
          Password
        </Label>
        <div className="group relative">
          <Lock
            aria-hidden="true"
            className="text-muted-foreground group-focus-within:text-accent-blue transition-control pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
          />
          <Input
            id="signin-password"
            name="password"
            type="password"
            placeholder="Enter your password"
            required
            aria-invalid={!!fieldErrors?.password}
            aria-describedby={
              fieldErrors?.password ? "signin-password-error" : undefined
            }
            className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
          />
        </div>
        {fieldErrors?.password && (
          <p
            id="signin-password-error"
            className="text-destructive px-1 text-xs"
            role="alert"
          >
            {fieldErrors.password[0]}
          </p>
        )}
      </div>

      <div className="space-y-3 pt-2">
        <SubmitButton />
        <p className="text-muted-foreground text-center text-xs">
          Don&apos;t have an account? Use the &quot;Create Account&quot; tab
          instead.
        </p>
      </div>
    </div>
  );
}
