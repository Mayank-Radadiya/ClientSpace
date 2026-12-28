import { type NextRequest, NextResponse } from "next/server";
import { and, eq, exists, sql } from "drizzle-orm";
import { z } from "zod";
import { clients, contracts } from "@/db/schema";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { withRLS } from "@/db/rls";
import { dispatchSignedContractProcessing } from "@/features/contracts/server/dispatchSignedContractProcessing";
import { isInternalDocumentRequest } from "@/lib/auth/internal-request";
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
  request: NextRequest,
  { params }: { params: Promise<{ contractId: string }> },
): Promise<NextResponse> {
  const internal = isInternalDocumentRequest(request.headers);
  const hostOrgId = request.headers.get("x-org-id") ?? undefined;
  const ctx = internal ? null : await getSessionContext(hostOrgId);
  if (!internal && !ctx)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  if (
    ctx &&
    ctx.role !== "owner" &&
    ctx.role !== "admin" &&
    ctx.role !== "client"
  ) {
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
      eq(contracts.status, "signed"),
      ctx
        ? eq(contracts.orgId, ctx.orgId)
        : hostOrgId
          ? eq(contracts.orgId, hostOrgId)
          : undefined,
    );
    const columns = { orgId: true, pdfUrl: true } as const;
    // Team reads use RLS. A client must match the linked active client record.
    const contract =
      ctx?.role === "client"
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
                        sql`${clients.lifecycleStatus} <> 'archived'`,
                      ),
                    ),
                ),
              ),
              columns,
            }),
          )
        : ctx
          ? await withRLS(ctx, (tx) =>
              tx.query.contracts.findFirst({ where: scope, columns }),
            )
          : await withSystemRLS((tx) =>
              tx.query.contracts.findFirst({ where: scope, columns }),
            );

    if (!contract)
      return NextResponse.json(
        { error: "Contract not found" },
        { status: 404, headers },
      );
    if (!contract.pdfUrl) {
      await dispatchSignedContractProcessing(contractId, contract.orgId);
      return NextResponse.json(
        {
          pdfStatus: "pending",
          message: "The signed PDF is pending. Retry shortly.",
        },
        { status: 202, headers: { ...headers, "Retry-After": "5" } },
      );
    }

    const object = resolvePrivateDocument(
      "contracts-pdf",
      contract.pdfUrl,
      contract.orgId,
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
