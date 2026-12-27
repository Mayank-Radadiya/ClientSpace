import type { Metadata } from "next";
import { Globe, ArrowLeft } from "lucide-react";
import { getAppOrigin } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Portal unavailable",
  robots: { index: false, follow: false },
};

export default function DomainNotFoundPage() {
  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <section className="bg-card w-full max-w-md space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <span className="bg-muted text-muted-foreground mx-auto grid size-11 place-items-center rounded-lg">
          <Globe aria-hidden className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          This portal is unavailable
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          The domain is unverified or has been removed. Contact the agency that
          sent you this link for the current portal address.
        </p>
        <a
          href={getAppOrigin()}
          className="text-link inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline underline-offset-4"
        >
          <ArrowLeft aria-hidden className="h-4 w-4" />
          Return to homepage
        </a>
      </section>
    </main>
  );
}
