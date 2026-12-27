import { checkSharedRateLimit } from "@/lib/rate-limit-availability";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { CheckCircle2, Clock3, Link2Off } from "lucide-react";
import { signingTokenSchema } from "@/lib/contracts/signing-token";
import { contractSignRateLimit } from "@/lib/rateLimit";
import { getSigningStatus } from "./signing-status";

export const metadata: Metadata = {
  title: "Signing status",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SigningSuccessPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let status: Awaited<ReturnType<typeof getSigningStatus>> | "unavailable" =
    "invalid";

  if (signingTokenSchema.safeParse(token).success) {
    try {
      const requestHeaders = await headers();
      const ip =
        requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        "unknown";
      const success = await checkSharedRateLimit(
        contractSignRateLimit,
        `success:${ip}`,
      );
      status = success ? await getSigningStatus(token) : "unavailable";
    } catch {
      status = "unavailable";
    }
  }

  const Icon =
    status === "signed"
      ? CheckCircle2
      : status === "pending"
        ? Clock3
        : Link2Off;

  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <section className="bg-card w-full max-w-md space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <span
          className={
            status === "signed"
              ? "bg-success-soft text-success mx-auto grid size-11 place-items-center rounded-lg"
              : "bg-muted text-muted-foreground mx-auto grid size-11 place-items-center rounded-lg"
          }
        >
          <Icon aria-hidden className="size-5" />
        </span>
        {status === "signed" ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">
              Document signed
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Your signature has been recorded. You can close this tab.
            </p>
          </>
        ) : status === "pending" ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">
              Signature pending
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Open the signing page to review and sign the document.
            </p>
            <Link
              className="text-link inline-flex min-h-11 items-center rounded-md text-sm font-medium underline underline-offset-4"
              href={`/sign/${token}`}
            >
              Open signing page
            </Link>
          </>
        ) : status === "unavailable" ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">
              Signing status unavailable
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Try refreshing the page in a few minutes.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">
              Signing link unavailable
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Ask the sender for a current signing link.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
