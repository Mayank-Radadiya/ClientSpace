import type { NextRequest } from "next/server";
import { findShareDownload } from "@/features/share-links/server/public-share";
import {
  allowShareRequest,
  shareRequestIdentity,
} from "@/features/share-links/server/rate-limit";
import {
  attachmentFilename,
  SHARE_PRIVATE_HEADERS,
} from "@/features/share-links/server/security";
import { createShortLivedSignedUrl } from "@/lib/storage/private-documents";

const headers = {
  ...SHARE_PRIVATE_HEADERS,
  "X-Content-Type-Options": "nosniff",
};

function unavailable(status = 404) {
  return new Response(
    status === 429
      ? "Too many requests. Try again later."
      : "Download unavailable.",
    { status, headers },
  );
}

/** Stream an authorized attachment without publishing the private storage URL. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  if (
    !(await allowShareRequest(
      "download",
      shareRequestIdentity(request.headers),
    ))
  ) {
    return unavailable(429);
  }

  const { token } = await params;
  try {
    const asset = await findShareDownload(
      token,
      request.nextUrl.searchParams.get("receipt"),
    );
    if (!asset) return unavailable();

    const signed = await createShortLivedSignedUrl({
      ...asset.object,
      expiresInSeconds: 60,
    });
    if (!signed) return unavailable();

    const upstream = await fetch(signed, {
      cache: "no-store",
      redirect: "error",
      signal: request.signal,
    });
    if (!upstream.ok || !upstream.body) return unavailable();

    return new Response(upstream.body, {
      headers: {
        ...headers,
        "Content-Disposition": `attachment; filename="${attachmentFilename(asset.name)}"`,
        "Content-Type": "application/octet-stream",
      },
    });
  } catch {
    return unavailable(503);
  }
}
