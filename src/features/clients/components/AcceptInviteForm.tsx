"use client";

import { useState, useActionState } from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { Building2, Lock, Mail, User } from "lucide-react";
import Image from "next/image";
import type { InvitationWithDetails } from "../server/queries";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useFormStatus } from "react-dom";
import {
  acceptInviteSignUpAction,
  acceptInviteSignInAction,
} from "../server/actions";

type AcceptInviteFormProps = {
  invitation: InvitationWithDetails;
  token: string;
};

const EASE_OUT_QUART = [0.25, 1, 0.5, 1] as const;

const containerVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.04,
      ease: EASE_OUT_QUART,
      duration: 0.2,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: EASE_OUT_QUART },
  },
};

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
  const [activeTab, setActiveTab] = useState<"signup" | "signin">("signup");
  const reducedMotion = useReducedMotion();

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
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.2, ease: EASE_OUT_QUART }}
      className="relative z-10 w-full max-w-[520px]"
    >
      <div className="bg-card border-border relative z-10 overflow-hidden rounded-(--radius-panel) border p-6 shadow-(--shadow-panel) sm:p-8">
        <motion.div
          variants={containerVariants}
          initial={reducedMotion ? false : "hidden"}
          animate="show"
          className="flex flex-col space-y-6"
        >
          {/* Header */}
          <div className="space-y-2.5 text-center">
            <motion.div
              variants={itemVariants}
              className="bg-accent-blue-soft border-border mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border"
            >
              <Image src="/logo.svg" alt="ClientSpace" width={24} height={24} />
            </motion.div>
            <motion.h2
              variants={itemVariants}
              className="text-foreground text-2xl font-semibold tracking-tight"
            >
              You&apos;ve been invited!
            </motion.h2>
            <motion.p
              variants={itemVariants}
              className="text-muted-foreground text-sm leading-relaxed"
            >
              <strong className="text-foreground font-semibold">
                {invitation.organization.name}
              </strong>{" "}
              has invited you to access their client portal.
            </motion.p>
          </div>

          {/* Invitation Details */}
          <motion.div
            variants={itemVariants}
            className="bg-muted/40 border-border rounded-lg border p-4"
          >
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Building2
                  className="text-muted-foreground h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">Company:</span>
                <span className="text-foreground font-medium">
                  {invitation.client.companyName || "N/A"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <User
                  className="text-muted-foreground h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">Contact:</span>
                <span className="text-foreground font-medium">
                  {invitation.client.contactName || "N/A"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Mail
                  className="text-muted-foreground h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-muted-foreground">Email:</span>
                <span className="text-foreground font-medium">
                  {invitation.email}
                </span>
              </div>
            </div>
          </motion.div>

          {/* Error Display */}
          {currentState.error && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reducedMotion ? 0 : 0.16 }}
              role="alert"
              className="bg-danger-soft border-danger/25 text-danger flex items-center gap-2 rounded-lg border p-3 text-sm font-medium"
            >
              <span
                className="bg-danger h-1.5 w-1.5 shrink-0 rounded-full"
                aria-hidden="true"
              />
              {currentState.error}
            </motion.div>
          )}

          {/* Tabs for Sign Up / Sign In */}
          <motion.div variants={itemVariants}>
            <Tabs
              value={activeTab}
              onValueChange={(value) =>
                setActiveTab(value as "signup" | "signin")
              }
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signup">Create Account</TabsTrigger>
                <TabsTrigger value="signin">Sign In</TabsTrigger>
              </TabsList>

              {/* Sign Up Tab */}
              <TabsContent value="signup" className="mt-6">
                <form action={signUpAction} className="space-y-4">
                  <input type="hidden" name="token" value={token} />
                  <input type="hidden" name="email" value={invitation.email} />

                  {/* Email (read-only) */}
                  <div className="space-y-1.5">
                    <div className="group relative">
                      <Mail
                        className="text-muted-foreground absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <Input
                        type="email"
                        value={invitation.email}
                        readOnly
                        disabled
                        className="bg-muted/60 border-border h-11 cursor-not-allowed rounded-lg pr-4 pl-10 text-sm font-medium"
                      />
                    </div>
                    <p className="text-muted-foreground px-1 text-xs">
                      This email is locked to your invitation
                    </p>
                  </div>

                  {/* Name */}
                  <div className="space-y-1.5">
                    <div className="group relative">
                      <User
                        className="text-muted-foreground group-focus-within:text-accent-blue transition-control absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <Input
                        id="name"
                        name="name"
                        type="text"
                        placeholder="Your full name"
                        required
                        defaultValue={invitation.client.contactName || ""}
                        className="bg-background border-input hover:border-border-strong transition-control h-11 rounded-lg pr-4 pl-10 text-sm font-medium"
                      />
                    </div>
                    {signUpState.fieldErrors?.name && (
                      <p className="text-destructive px-1 text-xs" role="alert">
                        {signUpState.fieldErrors.name[0]}
                      </p>
                    )}
                  </div>

                  {/* Password */}
                  <div className="space-y-1.5">
                    <div className="group relative">
                      <Lock
                        className="text-muted-foreground group-focus-within:text-accent-blue transition-control absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <Input
                        id="password"
                        name="password"
                        type="password"
                        placeholder="Create a password (min 8 chars)"
                        required
                        className="bg-background border-input hover:border-border-strong transition-control h-11 rounded-lg pr-4 pl-10 text-sm font-medium"
                      />
                    </div>
                    {signUpState.fieldErrors?.password && (
                      <p className="text-destructive px-1 text-xs" role="alert">
                        {signUpState.fieldErrors.password[0]}
                      </p>
                    )}
                  </div>

                  {/* Confirm Password */}
                  <div className="space-y-1.5">
                    <div className="group relative">
                      <Lock
                        className="text-muted-foreground group-focus-within:text-accent-blue transition-control absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <Input
                        id="confirmPassword"
                        name="confirmPassword"
                        type="password"
                        placeholder="Confirm your password"
                        required
                        className="bg-background border-input hover:border-border-strong transition-control h-11 rounded-lg pr-4 pl-10 text-sm font-medium"
                      />
                    </div>
                    {signUpState.fieldErrors?.confirmPassword && (
                      <p className="text-destructive px-1 text-xs" role="alert">
                        {signUpState.fieldErrors.confirmPassword[0]}
                      </p>
                    )}
                  </div>

                  <div className="pt-2">
                    <SubmitButton mode="signup" />
                  </div>
                </form>
              </TabsContent>

              {/* Sign In Tab */}
              <TabsContent value="signin" className="mt-6">
                <form action={signInAction} className="space-y-4">
                  <input type="hidden" name="token" value={token} />
                  <input type="hidden" name="email" value={invitation.email} />

                  {/* Email (read-only) */}
                  <div className="space-y-1.5">
                    <div className="group relative">
                      <Mail
                        className="text-muted-foreground absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <Input
                        type="email"
                        value={invitation.email}
                        readOnly
                        disabled
                        className="bg-muted/60 border-border h-11 cursor-not-allowed rounded-lg pr-4 pl-10 text-sm font-medium"
                      />
                    </div>
                    <p className="text-muted-foreground px-1 text-xs">
                      This email is locked to your invitation
                    </p>
                  </div>

                  {/* Password */}
                  <div className="space-y-1.5">
                    <div className="group relative">
                      <Lock
                        className="text-muted-foreground group-focus-within:text-accent-blue transition-control absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <Input
                        id="signin-password"
                        name="password"
                        type="password"
                        placeholder="Enter your password"
                        required
                        className="bg-background border-input hover:border-border-strong transition-control h-11 rounded-lg pr-4 pl-10 text-sm font-medium"
                      />
                    </div>
                    {signInState.fieldErrors?.password && (
                      <p className="text-destructive px-1 text-xs" role="alert">
                        {signInState.fieldErrors.password[0]}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 pt-2">
                    <SubmitButton mode="signin" />
                    <p className="text-muted-foreground text-center text-xs">
                      Don&apos;t have an account? Use the &quot;Create
                      Account&quot; tab instead.
                    </p>
                  </div>
                </form>
              </TabsContent>
            </Tabs>
          </motion.div>
        </motion.div>
      </div>
    </motion.div>
  );
}
