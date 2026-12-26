import type { Metadata } from "next";
import { Globe, ArrowLeft } from "lucide-react";
import { getAppOrigin } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Portal unavailable",
  robots: { index: false, follow: false },
};

export default function DomainNotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="bg-card w-full max-w-md space-y-4 rounded-lg border p-6 text-center">
        <Globe aria-hidden className="text-muted-foreground mx-auto h-8 w-8" />
        <h1 className="text-xl font-semibold">This portal is unavailable</h1>
        <p className="text-muted-foreground text-sm">
          The domain is unverified or has been removed. Contact the agency that
          sent you this link for the current portal address.
        </p>
        <a
          href={getAppOrigin()}
          className="text-primary inline-flex items-center gap-2 text-sm underline underline-offset-4"
        >
          <ArrowLeft aria-hidden className="h-4 w-4" />
          Return to homepage
        </a>
      </section>
    </main>
  );
}
