import { checkSharedRateLimit } from "@/lib/rate-limit-availability";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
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

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="bg-card w-full max-w-md space-y-3 rounded-lg border p-6 text-center">
        {status === "signed" ? (
          <>
            <CheckCircle2
              aria-hidden
              className="text-primary mx-auto h-9 w-9"
            />
            <h1 className="text-xl font-semibold">Document signed</h1>
            <p className="text-muted-foreground text-sm">
              Your signature has been recorded. You can close this tab.
            </p>
          </>
        ) : status === "pending" ? (
          <>
            <h1 className="text-xl font-semibold">Signature pending</h1>
            <p className="text-muted-foreground text-sm">
              Open the signing page to review and sign the document.
            </p>
            <Link
              className="text-primary text-sm underline"
              href={`/sign/${token}`}
            >
              Open signing page
            </Link>
          </>
        ) : status === "unavailable" ? (
          <>
            <h1 className="text-xl font-semibold">
              Signing status unavailable
            </h1>
            <p className="text-muted-foreground text-sm">
              Try refreshing the page in a few minutes.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Signing link unavailable</h1>
            <p className="text-muted-foreground text-sm">
              Ask the sender for a current signing link.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
