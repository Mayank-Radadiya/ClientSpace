import {
  hasRedisRateLimitConfig,
  usesLocalRateLimitFallback,
} from "@/lib/rate-limit-availability";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { PublicShareView } from "@/features/share-links/components/PublicShareView";
import { readShare } from "@/features/share-links/server/public-share";
import {
  allowShareRequest,
  shareRequestIdentity,
} from "@/features/share-links/server/rate-limit";
import { SHARE_COOKIE_NAME } from "@/features/share-links/server/security";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shared review",
  description: "Review a shared project or asset.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const requestHeaders = await headers();
  // Next.js removes Flight headers during proxy execution and restores them for rendering.
  if (
    requestHeaders.has("next-router-prefetch") ||
    requestHeaders.has("next-router-segment-prefetch")
  ) {
    return null;
  }

  const { token } = await params;
  if (
    !(await allowShareRequest("lookup", shareRequestIdentity(requestHeaders)))
  ) {
    const state =
      hasRedisRateLimitConfig() || usesLocalRateLimitFallback()
        ? "limited"
        : "unavailable";
    return <PublicShareView token={token} result={{ state }} />;
  }

  const unlock = (await cookies()).get(SHARE_COOKIE_NAME)?.value;
  const result = await readShare(token, unlock);
  return <PublicShareView token={token} result={result} />;
}
