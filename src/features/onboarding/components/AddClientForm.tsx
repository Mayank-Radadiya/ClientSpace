"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, Building2, Loader2, Mail, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  onboardClientAction,
  type OnboardClientState,
} from "../server/actions";

const initialState: OnboardClientState = {};
const fields = [
  {
    name: "companyName",
    label: "Company name",
    placeholder: "Acme Corp",
    type: "text",
    icon: Building2,
  },
  {
    name: "contactName",
    label: "Primary contact",
    placeholder: "Jane Doe",
    type: "text",
    icon: User,
  },
  {
    name: "email",
    label: "Client email",
    placeholder: "jane@acme.com",
    type: "email",
    icon: Mail,
  },
] as const;

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="group h-11 w-full" disabled={pending}>
      {pending && (
        <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
      )}
      {pending ? "Adding client…" : "Add your first client"}
      {!pending && (
        <ArrowRight
          aria-hidden
          className="transition-control size-4 motion-safe:group-hover:translate-x-0.5"
        />
      )}
    </Button>
  );
}

export function AddClientForm({
  orgId,
  workspaceName,
}: {
  orgId: string;
  workspaceName: string;
}) {
  const [state, formAction, pending] = useActionState(
    onboardClientAction,
    initialState,
  );
  const router = useRouter();

  return (
    <section className="bg-card text-card-foreground w-full space-y-5 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
      {state.warning ? (
        <>
          <p
            role="alert"
            className="bg-warning-soft text-warning border-warning/25 rounded-md border p-3 text-sm"
          >
            {state.warning}
          </p>
          <Button className="h-11" asChild>
            <Link href="/dashboard">Continue to dashboard</Link>
          </Button>
        </>
      ) : (
        <>
          <header className="space-y-2 text-center">
            <div
              className="bg-accent-blue-soft text-accent-blue mx-auto mb-4 grid size-11 place-items-center rounded-lg text-sm font-semibold"
              aria-label="Step 2"
            >
              2
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Add your first client
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Add a client to {workspaceName}. You can always add more later.
            </p>
          </header>
          <form action={formAction} aria-busy={pending} className="space-y-4">
            <input type="hidden" name="orgId" value={orgId} />
            {state.error && (
              <p
                role="alert"
                className="bg-danger-soft text-destructive border-destructive/25 rounded-md border p-3 text-sm"
              >
                {state.error}
              </p>
            )}
            {fields.map(({ name, label, placeholder, type, icon: Icon }) => {
              const error = state.fieldErrors?.[name]?.[0];
              return (
                <div key={name} className="space-y-2">
                  <Label htmlFor={name} className="text-xs font-medium">
                    {label}
                  </Label>
                  <div className="relative">
                    <Icon
                      aria-hidden
                      className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
                    />
                    <Input
                      id={name}
                      name={name}
                      type={type}
                      placeholder={placeholder}
                      required
                      aria-invalid={!!error}
                      aria-describedby={error ? `${name}-error` : undefined}
                      className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
                    />
                  </div>
                  {error && (
                    <p
                      id={`${name}-error`}
                      role="alert"
                      className="text-destructive text-sm"
                    >
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
            <div className="grid gap-2 pt-1">
              <SubmitButton />
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-full"
                onClick={() => router.push("/dashboard")}
              >
                Skip for now
              </Button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
