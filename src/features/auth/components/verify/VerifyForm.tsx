"use client";

import { Button } from "@/components/ui/button";
import { ArrowLeft, Inbox } from "lucide-react";
import Link from "next/link";

interface VerifyFormProps {
  heading?: string;
  desc?: string;
}

function VerifyForm({ heading, desc }: VerifyFormProps) {
  return (
    <section className="bg-card text-card-foreground border-border motion-safe:animate-in motion-safe:fade-in mx-auto w-full max-w-md rounded-xl border p-5 shadow-(--shadow-panel) duration-(--duration-base) ease-(--ease-out-quart) sm:p-8">
      <div className="flex flex-col items-center text-center">
        <span className="bg-accent-blue-soft text-accent-blue mx-auto mb-4 grid size-11 place-items-center rounded-lg">
          <Inbox aria-hidden className="size-5" />
        </span>

        <div className="space-y-2">
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            {heading || "Check your email"}
          </h1>
          <p className="text-muted-foreground mx-auto max-w-xs text-sm leading-relaxed">
            {desc || "We've sent a verification link to your email address."}
          </p>
        </div>

        <div className="mt-6 flex w-full flex-col items-center gap-3">
          <Button variant="outline" className="group h-11 w-full" asChild>
            <Link
              href="/login"
              className="flex items-center justify-center gap-2"
            >
              <ArrowLeft
                aria-hidden
                className="text-muted-foreground transition-control size-4 motion-safe:group-hover:-translate-x-0.5"
              />
              <span>Back to login</span>
            </Link>
          </Button>

          <p className="text-muted-foreground mt-2 w-full border-t pt-3 text-sm">
            Didn&apos;t receive it?{" "}
            <button
              type="button"
              className="text-link hover:text-link/80 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex min-h-8 cursor-pointer items-center rounded-md px-1 font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:opacity-80 disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11"
            >
              Click to resend
            </button>
          </p>
        </div>
      </div>
    </section>
  );
}

export default VerifyForm;
