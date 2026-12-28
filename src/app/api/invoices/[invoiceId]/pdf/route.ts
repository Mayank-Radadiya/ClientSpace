import { isInternalDocumentRequest } from "@/lib/auth/internal-request";
import { type NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { invoices } from "@/db/schema";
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

/** Redirect an authorized invoice request to a short-lived PDF URL. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> },
): Promise<NextResponse> {
  const internal = isInternalDocumentRequest(req.headers);
  const hostOrgId = req.headers.get("x-org-id") ?? undefined;
  const ctx = internal ? null : await getSessionContext(hostOrgId);
  if (!internal && !ctx)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );

  const { invoiceId } = await params;
  if (!z.uuid().safeParse(invoiceId).success) {
    return NextResponse.json(
      { error: "Invalid invoice ID" },
      { status: 400, headers },
    );
  }

  try {
    const invoiceIdFilter = eq(invoices.id, invoiceId);
    const query = {
      columns: {
        orgId: true,
        pdfUrl: true,
        pdfStorageBucket: true,
        pdfStorageKey: true,
        pdfStatus: true,
      },
      with: {
        client: {
          columns: {
            userId: true,
            orgId: true,
            status: true,
            lifecycleStatus: true,
          },
        },
      },
    } as const;

    const invoice = ctx
      ? await withRLS(ctx, (tx) =>
          tx.query.invoices.findFirst({
            ...query,
            where: and(
              invoiceIdFilter,
              eq(invoices.orgId, ctx.orgId),
              ctx.role === "client" ? ne(invoices.status, "draft") : undefined,
            ),
          }),
        )
      : await withSystemRLS((tx) =>
          tx.query.invoices.findFirst({
            ...query,
            where: and(
              invoiceIdFilter,
              hostOrgId ? eq(invoices.orgId, hostOrgId) : undefined,
            ),
          }),
        );

    if (!invoice)
      return NextResponse.json(
        { error: "Invoice not found" },
        { status: 404, headers },
      );
    if (
      ctx?.role === "client" &&
      (invoice.client?.userId !== ctx.userId ||
        invoice.client.orgId !== ctx.orgId ||
        invoice.client.status !== "active" ||
        invoice.client.lifecycleStatus === "archived")
    ) {
      return NextResponse.json(
        { error: "Forbidden" },
        { status: 403, headers },
      );
    }

    if (invoice.pdfStatus === "pending" || invoice.pdfStatus === "generating") {
      return NextResponse.json(
        {
          error: "PDF is being generated",
          pdfStatus: invoice.pdfStatus,
          message:
            "The PDF for this invoice is being prepared. Please try again in a few seconds.",
        },
        { status: 202, headers },
      );
    }

    if (invoice.pdfStatus === "failed") {
      return NextResponse.json(
        {
          error: "PDF generation failed",
          pdfStatus: "failed",
          message:
            "PDF generation failed for this invoice. Use the Retry PDF button in the dashboard.",
        },
        { status: 503, headers },
      );
    }

    // When typed fields are present, reject inconsistent data rather than falling back.
    const reference =
      invoice.pdfStorageBucket === null && invoice.pdfStorageKey === null
        ? invoice.pdfUrl
        : invoice.pdfStorageBucket === "invoices-pdf"
          ? invoice.pdfStorageKey
          : null;
    const object = resolvePrivateDocument(
      "invoices-pdf",
      reference,
      invoice.orgId,
      invoiceId,
    );
    if (invoice.pdfStatus !== "ready" || !object) {
      return NextResponse.json(
        { error: "PDF not available", pdfStatus: invoice.pdfStatus },
        { status: 404, headers },
      );
    }

    const signedUrl = await createShortLivedSignedUrl({
      ...object,
      expiresInSeconds: PRIVATE_DOCUMENT_TTL_SECONDS,
      download: true,
    });
    if (signedUrl)
      return NextResponse.redirect(signedUrl, { status: 302, headers });
  } catch {
    // Never return provider or database error details to the caller.
  }

  return NextResponse.json(
    { error: "Failed to retrieve PDF" },
    { status: 500, headers },
  );
}
