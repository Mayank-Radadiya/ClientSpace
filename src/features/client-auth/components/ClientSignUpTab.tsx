"use client";

import { Lock, Mail, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useFormStatus } from "react-dom";
import type { InvitationWithDetails } from "@/features/clients/server/queries";

type ClientSignUpTabProps = {
  invitation: InvitationWithDetails;
  token: string;
  fieldErrors?: Partial<Record<string, string[]>>;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-11 w-full" disabled={pending}>
      {pending ? "Creating account..." : "Create Account & Accept"}
    </Button>
  );
}

export function ClientSignUpTab({
  invitation,
  token,
  fieldErrors,
}: ClientSignUpTabProps) {
  return (
    <div className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="email" value={invitation.email} />

      {/* Email (read-only) */}
      <div className="space-y-1.5">
        <Label
          htmlFor="signup-email"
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
            id="signup-email"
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

      {/* Name */}
      <div className="space-y-1.5">
        <Label htmlFor="name" className="text-foreground text-xs font-medium">
          Full name
        </Label>
        <div className="group relative">
          <User
            aria-hidden="true"
            className="text-muted-foreground group-focus-within:text-accent-blue transition-control pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
          />
          <Input
            id="name"
            name="name"
            type="text"
            placeholder="Your full name"
            required
            defaultValue={invitation.client.contactName || ""}
            aria-invalid={!!fieldErrors?.name}
            aria-describedby={fieldErrors?.name ? "name-error" : undefined}
            className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
          />
        </div>
        {fieldErrors?.name && (
          <p
            id="name-error"
            className="text-destructive px-1 text-xs"
            role="alert"
          >
            {fieldErrors.name[0]}
          </p>
        )}
      </div>

      {/* Password */}
      <div className="space-y-1.5">
        <Label
          htmlFor="password"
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
            id="password"
            name="password"
            type="password"
            placeholder="Create a password (min 8 chars)"
            required
            aria-invalid={!!fieldErrors?.password}
            aria-describedby={
              fieldErrors?.password ? "password-error" : undefined
            }
            className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
          />
        </div>
        {fieldErrors?.password && (
          <p
            id="password-error"
            className="text-destructive px-1 text-xs"
            role="alert"
          >
            {fieldErrors.password[0]}
          </p>
        )}
      </div>

      {/* Confirm Password */}
      <div className="space-y-1.5">
        <Label
          htmlFor="confirmPassword"
          className="text-foreground text-xs font-medium"
        >
          Confirm password
        </Label>
        <div className="group relative">
          <Lock
            aria-hidden="true"
            className="text-muted-foreground group-focus-within:text-accent-blue transition-control pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
          />
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            placeholder="Confirm your password"
            required
            aria-invalid={!!fieldErrors?.confirmPassword}
            aria-describedby={
              fieldErrors?.confirmPassword
                ? "confirm-password-error"
                : undefined
            }
            className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
          />
        </div>
        {fieldErrors?.confirmPassword && (
          <p
            id="confirm-password-error"
            className="text-destructive px-1 text-xs"
            role="alert"
          >
            {fieldErrors.confirmPassword[0]}
          </p>
        )}
      </div>

      <div className="pt-2">
        <SubmitButton />
      </div>
    </div>
  );
}
