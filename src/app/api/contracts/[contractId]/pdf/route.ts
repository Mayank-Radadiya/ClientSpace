import { type NextRequest, NextResponse } from "next/server";
import { and, eq, exists } from "drizzle-orm";
import { z } from "zod";
import { clients, contracts } from "@/db/schema";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { withRLS } from "@/db/rls";
import { getSessionContext } from "@/lib/auth/session";
import {
  createShortLivedSignedUrl,
  PRIVATE_DOCUMENT_TTL_SECONDS,
  resolvePrivateDocument,
} from "@/lib/storage/private-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

/** Redirect authorized parties to a short-lived URL for the signed contract. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ contractId: string }> },
): Promise<NextResponse> {
  const ctx = await getSessionContext();
  if (!ctx)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  if (ctx.role !== "owner" && ctx.role !== "admin" && ctx.role !== "client") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  }

  const { contractId } = await params;
  if (!z.uuid().safeParse(contractId).success) {
    return NextResponse.json(
      { error: "Invalid contract ID" },
      { status: 400, headers },
    );
  }

  try {
    const scope = and(
      eq(contracts.id, contractId),
      eq(contracts.orgId, ctx.orgId),
      eq(contracts.status, "signed"),
    );
    // Contracts are team-readable under request RLS. For clients, the service
    // query grants access only through the exact active client linked to this contract.
    const contract =
      ctx.role === "client"
        ? await withSystemRLS((tx) =>
            tx.query.contracts.findFirst({
              where: and(
                scope,
                exists(
                  tx
                    .select({ id: clients.id })
                    .from(clients)
                    .where(
                      and(
                        eq(clients.id, contracts.clientId),
                        eq(clients.orgId, ctx.orgId),
                        eq(clients.userId, ctx.userId),
                        eq(clients.status, "active"),
                      ),
                    ),
                ),
              ),
              columns: { pdfUrl: true },
            }),
          )
        : await withRLS(ctx, (tx) =>
            tx.query.contracts.findFirst({
              where: scope,
              columns: { pdfUrl: true },
            }),
          );

    if (!contract)
      return NextResponse.json(
        { error: "Contract not found" },
        { status: 404, headers },
      );
    const object = resolvePrivateDocument(
      "contracts-pdf",
      contract.pdfUrl,
      ctx.orgId,
      contractId,
    );
    if (!object)
      return NextResponse.json(
        { error: "PDF not available" },
        { status: 404, headers },
      );

    const signedUrl = await createShortLivedSignedUrl({
      ...object,
      expiresInSeconds: PRIVATE_DOCUMENT_TTL_SECONDS,
      download: "signed-contract.pdf",
    });
    if (signedUrl)
      return NextResponse.redirect(signedUrl, { status: 302, headers });
  } catch {
    // Storage and database errors can contain record identifiers or credentials.
  }

  return NextResponse.json(
    { error: "Failed to retrieve PDF" },
    { status: 500, headers },
  );
}
