"use client";

import { useActionState, useState } from "react";
import { Building2, Lock, Mail, User, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { useFormStatus } from "react-dom";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input, type InputProps } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { InvitationWithDetails } from "../server/queries";
import {
  acceptInviteSignUpAction,
  acceptInviteSignInAction,
} from "../server/actions";

type AcceptInviteFormProps = {
  invitation: InvitationWithDetails;
  token: string;
};

type InviteFieldProps = InputProps & {
  id: string;
  label: string;
  icon: LucideIcon;
  hint?: string;
  error?: string;
};

function InviteField({
  id,
  label,
  icon: Icon,
  hint,
  error,
  ...input
}: InviteFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-foreground text-xs font-medium">
        {label}
      </Label>
      <div className="group relative">
        <Icon
          aria-hidden
          className="text-muted-foreground group-focus-within:text-accent-blue transition-control pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2"
        />
        <Input
          {...input}
          id={id}
          aria-invalid={!!error}
          aria-describedby={
            [hintId, errorId].filter(Boolean).join(" ") || undefined
          }
          className={cn(
            "border-input h-11 rounded-lg text-sm font-medium [&>input]:h-full [&>input]:pr-4 [&>input]:pl-10",
            input.readOnly && "bg-muted/60",
          )}
        />
      </div>
      {hint && (
        <p id={hintId} className="text-muted-foreground px-1 text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-destructive px-1 text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function SubmitButton({ mode }: { mode: "signup" | "signin" }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending
        ? mode === "signup"
          ? "Creating account..."
          : "Signing in..."
        : mode === "signup"
          ? "Create Account & Accept"
          : "Sign In & Accept"}
    </Button>
  );
}

export function AcceptInviteForm({ invitation, token }: AcceptInviteFormProps) {
  const [activeTab, setActiveTab] = useState("signup");
  const [signUpState, signUpAction] = useActionState(
    acceptInviteSignUpAction,
    {},
  );
  const [signInState, signInAction] = useActionState(
    acceptInviteSignInAction,
    {},
  );
  const currentState = activeTab === "signup" ? signUpState : signInState;

  return (
    <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 relative z-10 w-full max-w-[520px] duration-(--duration-base) ease-(--ease-out-quart)">
      <div className="bg-card border-border relative z-10 flex flex-col space-y-6 overflow-hidden rounded-(--radius-panel) border p-6 shadow-(--shadow-panel) sm:p-8">
        <div className="space-y-2.5 text-center">
          <div className="bg-accent-blue-soft border-border mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border">
            <Image src="/logo.svg" alt="ClientSpace" width={24} height={24} />
          </div>
          <h2 className="text-foreground text-2xl font-semibold tracking-tight">
            You&apos;ve been invited!
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            <strong className="text-foreground font-semibold">
              {invitation.organization.name}
            </strong>{" "}
            has invited you to access their client portal.
          </p>
        </div>

        <div className="bg-muted/40 border-border rounded-lg border p-4">
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <Building2
                className="text-muted-foreground h-4 w-4 shrink-0"
                aria-hidden
              />
              <span className="text-muted-foreground shrink-0">Company:</span>
              <span className="text-foreground font-medium">
                {invitation.client.companyName || "N/A"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <User
                className="text-muted-foreground h-4 w-4 shrink-0"
                aria-hidden
              />
              <span className="text-muted-foreground shrink-0">Contact:</span>
              <span className="text-foreground font-medium">
                {invitation.client.contactName || "N/A"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Mail
                className="text-muted-foreground h-4 w-4 shrink-0"
                aria-hidden
              />
              <span className="text-muted-foreground shrink-0">Email:</span>
              <span className="text-foreground font-medium">
                {invitation.email}
              </span>
            </div>
          </div>
        </div>

        {currentState.error && (
          <div
            role="alert"
            className="bg-danger-soft border-danger/25 text-danger motion-safe:animate-in motion-safe:fade-in flex items-center gap-2 rounded-lg border p-3 text-sm font-medium duration-(--duration-fast)"
          >
            <span
              className="bg-danger size-1.5 shrink-0 rounded-full"
              aria-hidden
            />
            {currentState.error}
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signup">Create Account</TabsTrigger>
            <TabsTrigger value="signin">Sign In</TabsTrigger>
          </TabsList>

          <TabsContent value="signup" className="mt-6">
            <form action={signUpAction} className="space-y-4">
              <input type="hidden" name="token" value={token} />
              <InviteField
                id="signup-email"
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                value={invitation.email}
                icon={Mail}
                readOnly
                hint="This email is locked to your invitation"
                error={signUpState.fieldErrors?.email?.[0]}
              />
              <InviteField
                id="name"
                label="Full name"
                name="name"
                autoComplete="name"
                defaultValue={invitation.client.contactName || ""}
                required
                icon={User}
                error={signUpState.fieldErrors?.name?.[0]}
              />
              <InviteField
                id="password"
                label="Password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                icon={Lock}
                hint="Use at least 8 characters"
                error={signUpState.fieldErrors?.password?.[0]}
              />
              <InviteField
                id="confirmPassword"
                label="Confirm password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                icon={Lock}
                error={signUpState.fieldErrors?.confirmPassword?.[0]}
              />
              <div className="pt-2">
                <SubmitButton mode="signup" />
              </div>
            </form>
          </TabsContent>

          <TabsContent value="signin" className="mt-6">
            <form action={signInAction} className="space-y-4">
              <input type="hidden" name="token" value={token} />
              <InviteField
                id="signin-email"
                label="Email address"
                name="email"
                type="email"
                autoComplete="username"
                value={invitation.email}
                icon={Mail}
                readOnly
                hint="This email is locked to your invitation"
                error={signInState.fieldErrors?.email?.[0]}
              />
              <InviteField
                id="signin-password"
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                icon={Lock}
                error={signInState.fieldErrors?.password?.[0]}
              />
              <div className="space-y-3 pt-2">
                <SubmitButton mode="signin" />
                <p className="text-muted-foreground text-center text-xs">
                  Don&apos;t have an account? Use the &quot;Create Account&quot;
                  tab instead.
                </p>
              </div>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
