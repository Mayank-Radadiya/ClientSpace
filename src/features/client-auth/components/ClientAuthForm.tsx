"use client";

import { useActionState, useState } from "react";
import { Building2, Mail, User } from "lucide-react";
import Image from "next/image";
import type { InvitationWithDetails } from "@/features/clients/server/queries";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  acceptInviteSignInAction,
  acceptInviteSignUpAction,
} from "@/features/clients/server/actions";
import { ClientSignUpTab } from "./ClientSignUpTab";
import { ClientSignInTab } from "./ClientSignInTab";

type ClientAuthFormProps = {
  invitation: InvitationWithDetails;
  token: string;
};

export function ClientAuthForm({ invitation, token }: ClientAuthFormProps) {
  const [activeTab, setActiveTab] = useState<"signup" | "signin">("signup");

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
    <div className="motion-safe:animate-in motion-safe:fade-in relative z-10 w-full max-w-lg duration-(--duration-base) ease-(--ease-out-quart)">
      <div className="bg-card text-card-foreground border-border relative z-10 overflow-hidden rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
        <div className="flex flex-col space-y-6">
          {/* Header */}
          <div className="space-y-2.5 text-center">
            <div className="bg-accent-blue-soft border-border mx-auto mb-3 grid size-11 place-items-center rounded-lg border">
              <Image src="/logo.svg" alt="ClientSpace" width={24} height={24} />
            </div>
            <h2 className="text-foreground text-2xl font-semibold tracking-tight">
              You&apos;ve been invited!
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed">
              <strong className="text-foreground font-semibold wrap-anywhere">
                {invitation.organization.name}
              </strong>{" "}
              has invited you to access their client portal.
            </p>
          </div>

          {/* Invitation Details */}
          <div className="bg-muted/50 border-border rounded-lg border p-4">
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Building2
                  aria-hidden="true"
                  className="text-muted-foreground size-4 shrink-0"
                />
                <span className="text-muted-foreground shrink-0">Company:</span>
                <span className="text-foreground font-medium wrap-anywhere">
                  {invitation.client.companyName || "N/A"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <User
                  aria-hidden="true"
                  className="text-muted-foreground size-4 shrink-0"
                />
                <span className="text-muted-foreground shrink-0">Contact:</span>
                <span className="text-foreground font-medium wrap-anywhere">
                  {invitation.client.contactName || "N/A"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Mail
                  aria-hidden="true"
                  className="text-muted-foreground size-4 shrink-0"
                />
                <span className="text-muted-foreground shrink-0">Email:</span>
                <span className="text-foreground font-medium wrap-anywhere">
                  {invitation.email}
                </span>
              </div>
            </div>
          </div>

          {/* Error Display */}
          {currentState.error && (
            <div
              role="alert"
              className="bg-danger-soft border-destructive/25 text-destructive motion-safe:animate-in motion-safe:fade-in flex items-center gap-2 rounded-lg border p-3 text-sm font-medium duration-(--duration-fast)"
            >
              <span
                aria-hidden="true"
                className="bg-destructive size-1.5 shrink-0 rounded-full"
              />
              {currentState.error}
            </div>
          )}

          {/* Tabs for Sign Up / Sign In */}
          <div>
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
              <TabsContent value="signup" className="mt-5">
                <form action={signUpAction}>
                  <ClientSignUpTab
                    invitation={invitation}
                    token={token}
                    fieldErrors={signUpState.fieldErrors}
                  />
                </form>
              </TabsContent>

              {/* Sign In Tab */}
              <TabsContent value="signin" className="mt-5">
                <form action={signInAction}>
                  <ClientSignInTab
                    invitation={invitation}
                    token={token}
                    fieldErrors={signInState.fieldErrors}
                  />
                </form>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}
