"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, Home } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error("[AppError]", error);
  }, [error]);

  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <section className="bg-card w-full max-w-md space-y-5 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <div className="flex justify-center">
          <span className="bg-danger-soft grid size-11 place-items-center rounded-lg">
            <AlertCircle aria-hidden className="text-destructive size-5" />
          </span>
        </div>

        <div className="space-y-2">
          <p className="text-muted-foreground font-mono text-xs">500</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            Something went wrong
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            The page couldn’t load. Try again or return to the dashboard.
          </p>
          {error.digest ? (
            <p className="text-muted-foreground font-mono text-xs wrap-anywhere">
              Error ID: {error.digest}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            onClick={reset}
            variant="default"
            className="h-11 w-full sm:w-auto"
          >
            Try again
          </Button>
          <Link
            href="/dashboard"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "border-control h-11 w-full sm:w-auto",
            )}
          >
            <Home aria-hidden className="size-4" />
            Back to dashboard
          </Link>
        </div>

        <p className="text-muted-foreground text-xs">Powered by ClientSpace</p>
      </section>
    </main>
  );
}
