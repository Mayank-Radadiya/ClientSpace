"use client";

import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Button } from "@/components/ui/button";
import "./globals.css";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RootGlobalError]", error);
  }, [error]);

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
            <section className="bg-card w-full max-w-md space-y-4 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
              <span className="bg-danger-soft text-destructive mx-auto grid size-11 place-items-center rounded-lg">
                <AlertCircle aria-hidden className="size-5" />
              </span>
              <h1 className="text-2xl font-semibold tracking-tight">
                Something went wrong
              </h1>
              <p className="text-muted-foreground text-sm leading-relaxed">
                ClientSpace couldn’t load. Try again to reopen the app.
              </p>
              {error.digest ? (
                <p className="text-muted-foreground font-mono text-xs wrap-anywhere">
                  Error ID: {error.digest}
                </p>
              ) : null}
              <Button
                type="button"
                onClick={reset}
                className="h-11 w-full sm:w-auto"
              >
                Try again
              </Button>
            </section>
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
