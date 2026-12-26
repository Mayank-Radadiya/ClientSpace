import { type NextRequest, NextResponse } from "next/server";
import {
  shareTokenSchema,
  unlockShareSchema,
} from "@/features/share-links/schemas";
import { unlockShare } from "@/features/share-links/server/public-share";
import {
  allowShareRequest,
  shareRequestIdentity,
} from "@/features/share-links/server/rate-limit";
import {
  hashShareToken,
  SHARE_COOKIE_NAME,
  SHARE_PRIVATE_HEADERS,
  SHARE_UNLOCK_SECONDS,
} from "@/features/share-links/server/security";

function reply(status: number) {
  return NextResponse.json(
    { ok: status === 200 },
    { status, headers: SHARE_PRIVATE_HEADERS },
  );
}

async function readPassword(request: NextRequest) {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim();
  if (contentType !== "application/json" || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let json = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) {
        await reader.cancel();
        return null;
      }
      json += decoder.decode(value, { stream: true });
    }

    const parsed = unlockShareSchema.safeParse(
      JSON.parse(json + decoder.decode()),
    );
    return parsed.success ? parsed.data.password : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

/** Unlock this public share for the requesting browser without consuming a view. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  if (
    request.headers.get("origin") !== request.nextUrl.origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return reply(403);

  if (
    !(await allowShareRequest(
      "password",
      shareRequestIdentity(request.headers),
    ))
  ) {
    return reply(429);
  }

  const { token } = await params;
  if (!shareTokenSchema.safeParse(token).success) return reply(401);
  const password = await readPassword(request);
  if (password === null) return reply(400);

  if (!(await allowShareRequest("password-link", hashShareToken(token))))
    return reply(429);

  try {
    const proof = await unlockShare(token, password);
    if (!proof) return reply(401);

    const response = reply(200);
    response.cookies.set(SHARE_COOKIE_NAME, proof, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: `/share/${token}`,
      maxAge: SHARE_UNLOCK_SECONDS,
    });
    return response;
  } catch {
    return reply(503);
  }
}
