"use client";

import { useActionState, useCallback, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Sparkles,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  createOrganizationAction,
  type CreateOrgState,
} from "../server/actions";
import SubmitButton from "./SubmitButton";

const initialState: CreateOrgState = {};
const workspaceTypes = [
  {
    value: "freelancer",
    title: "Freelancer",
    description: "Just me, flying solo.",
    icon: User,
  },
  {
    value: "agency",
    title: "Agency / team",
    description: "Working with a crew.",
    icon: Briefcase,
  },
] as const;

export function CreateOrganizationForm() {
  const [state, formAction] = useActionState(
    createOrganizationAction,
    initialState,
  );
  const [step, setStep] = useState(0);
  const [orgName, setOrgName] = useState("");
  const [orgType, setOrgType] = useState<"freelancer" | "agency" | "">("");
  const [previousState, setPreviousState] = useState(state);

  // Each submission can redirect to an invalid field once. Users can then advance again.
  if (state !== previousState) {
    setPreviousState(state);
    if (state.fieldErrors?.name) {
      setStep(1);
    } else if (state.fieldErrors?.type) {
      setStep(2);
    }
  }

  const goToNextStep = () => {
    if (step === 1 && orgName.trim().length >= 2) {
      setStep(2);
    } else if (step === 0) {
      setStep(1);
    }
  };

  const focusTypeHeading = useCallback((heading: HTMLHeadingElement | null) => {
    heading?.focus({ preventScroll: true });
  }, []);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      goToNextStep();
    }
  };

  return (
    <section className="bg-card text-card-foreground w-full rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
      <form action={formAction} className="flex flex-col">
        {/* Preserve values when their step is out of view. */}
        <input type="hidden" name="name" value={orgName} />
        <input type="hidden" name="type" value={orgType} />

        {state.error && (
          <p
            role="alert"
            className="bg-danger-soft border-destructive/25 text-destructive mb-5 flex items-start gap-2 rounded-md border p-3 text-sm"
          >
            <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        )}

        {step > 0 && (
          <div
            className="mb-5 flex gap-2"
            role="img"
            aria-label={`Step ${step} of 2`}
          >
            <span className="bg-accent-blue h-1 flex-1 rounded-full" />
            <span
              className={cn(
                "transition-control h-1 flex-1 rounded-full",
                step === 2 ? "bg-accent-blue" : "bg-muted",
              )}
            />
          </div>
        )}

        {step === 0 && (
          <div className="space-y-6 text-center">
            <header className="space-y-2">
              <span className="bg-accent-blue-soft text-accent-blue mx-auto mb-4 grid size-11 place-items-center rounded-lg">
                <Sparkles aria-hidden className="size-5" />
              </span>
              <h1 className="text-2xl font-semibold tracking-tight">
                Set up your workspace
              </h1>
              <p className="text-muted-foreground mx-auto max-w-xs text-sm leading-relaxed">
                Create a workspace to organize your clients, projects, and
                invoices.
              </p>
            </header>
            <Button
              type="button"
              className="group h-11 w-full"
              onClick={goToNextStep}
            >
              Get started
              <ArrowRight
                aria-hidden
                className="transition-control size-4 motion-safe:group-hover:translate-x-0.5"
              />
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-1 space-y-5 duration-(--duration-base) ease-(--ease-out-quart)">
            <header className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                Name your workspace
              </h1>
              <p className="text-muted-foreground text-sm leading-relaxed">
                This is your team&apos;s home. You can change the name later in
                settings.
              </p>
            </header>
            <div className="space-y-2">
              <Label htmlFor="name-input" className="text-xs font-medium">
                Workspace name
              </Label>
              <div className="relative">
                <Building2
                  aria-hidden
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
                />
                <Input
                  id="name-input"
                  value={orgName}
                  placeholder="Acme Design Studio"
                  onChange={(event) => setOrgName(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  autoFocus
                  aria-invalid={!!state.fieldErrors?.name}
                  aria-describedby={
                    state.fieldErrors?.name ? "workspace-name-error" : undefined
                  }
                  className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
                />
              </div>
              {state.fieldErrors?.name && (
                <p
                  id="workspace-name-error"
                  role="alert"
                  className="text-destructive text-sm"
                >
                  {state.fieldErrors.name[0]}
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <Button
                type="button"
                className="h-11 w-full"
                onClick={goToNextStep}
                disabled={orgName.trim().length < 2}
              >
                Continue
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-full"
                onClick={() => setStep(0)}
              >
                Back
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-1 space-y-5 duration-(--duration-base) ease-(--ease-out-quart)">
            <header className="space-y-2">
              <h1
                id="workspace-type-heading"
                ref={focusTypeHeading}
                tabIndex={-1}
                className="text-2xl font-semibold tracking-tight"
              >
                What best describes you?
              </h1>
              <p className="text-muted-foreground text-sm leading-relaxed">
                We&apos;ll tailor your dashboard and templates to your choice.
              </p>
            </header>
            <div
              role="group"
              aria-labelledby="workspace-type-heading"
              className="grid grid-cols-2 gap-3"
            >
              {workspaceTypes.map(
                ({ value, title, description, icon: Icon }) => {
                  const selected = orgType === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setOrgType(value)}
                      className={cn(
                        "bg-background transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background relative flex min-w-0 cursor-pointer flex-col items-start gap-2 rounded-md border p-3 text-left shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.985]",
                        selected
                          ? "border-accent-blue bg-accent-blue-soft/40"
                          : "border-control hover:border-accent-blue hover:bg-accent-blue-soft/30",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-9 place-items-center rounded-md",
                          selected
                            ? "bg-accent-blue-soft text-accent-blue"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon aria-hidden className="size-4" />
                      </span>
                      {selected && (
                        <CheckCircle2
                          aria-hidden
                          className="text-accent-blue absolute top-3 right-3 size-4"
                        />
                      )}
                      <span className="text-sm font-semibold">{title}</span>
                      <span className="text-muted-foreground text-xs leading-relaxed">
                        {description}
                      </span>
                    </button>
                  );
                },
              )}
            </div>
            {state.fieldErrors?.type && (
              <p role="alert" className="text-destructive text-sm">
                {state.fieldErrors.type[0]}
              </p>
            )}
            <div className="grid gap-2">
              <SubmitButton disabled={orgType === ""} />
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-full"
                onClick={() => setStep(1)}
              >
                Back
              </Button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
