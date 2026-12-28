import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Document, Page, Text, renderToBuffer } from "@react-pdf/renderer";
import { ContractPDF } from "../../src/features/contracts/components/ContractPDF";
import { InvoicePDF } from "../../src/features/invoices/components/InvoicePDF";
import { calculateTotals } from "../../src/features/invoices/schemas";
import { isolationPool } from "../../tests/isolation/database";
import { a, emailFor, storagePath } from "../../tests/isolation/fixtures";
import {
  invoiceItem,
  reviewProjectId,
  scopeOfWork,
  signedContractTitle,
} from "./design-demo";

const customer = {
  companyName: "Juniper Goods",
  contactName: "Sam Chen",
  email: emailFor(a.clientUser),
};

function projectPdf(title: string) {
  return renderToBuffer(
    <Document>
      <Page size="A4" style={{ padding: 48, fontSize: 12 }}>
        <Text style={{ fontSize: 24, marginBottom: 20 }}>{title}</Text>
        <Text>Juniper Spring Collection</Text>
        <Text style={{ marginTop: 12 }}>{scopeOfWork}</Text>
      </Page>
    </Document>,
  );
}

/** Serve only PDFs rendered for this loopback demo from the seeded fixture. */
export async function makeDesignStorage(
  appOrigin: string,
  projectViewerTokens: readonly string[],
) {
  const [studio] = await isolationPool<
    { name: string; accentColor: string | null }[]
  >`
    SELECT name, accent_color AS "accentColor"
    FROM organizations WHERE id = ${a.id}
  `;
  const [invoice] = await isolationPool`
    SELECT due_date::text, created_at, notes FROM invoices WHERE id = ${a.invoice}
  `;
  const [contract] = await isolationPool`
    SELECT signed_at, signature_hash FROM contracts WHERE id = ${a.contract}
  `;
  if (!invoice || !contract) throw new Error("Demo PDF records are missing.");
  if (!studio?.accentColor)
    throw new Error("Demo organization accent is missing.");
  const brandedStudio = {
    name: studio.name,
    logoUrl: null,
    accentColor: studio.accentColor,
  };

  const items = [invoiceItem];
  const [invoicePdf, contractPdf, concepts, brief, proof, dieline] =
    await Promise.all([
      renderToBuffer(
        InvoicePDF({
          invoice: {
            id: a.invoice,
            number: 1,
            status: "sent",
            currency: "USD",
            dueDate: invoice.due_date,
            createdAt: invoice.created_at,
            notes: invoice.notes,
          },
          items,
          totals: calculateTotals(items, 0),
          client: customer,
          org: brandedStudio,
        }),
      ),
      renderToBuffer(
        ContractPDF({
          contract: {
            id: a.contract,
            title: signedContractTitle,
            bodyPlainText: scopeOfWork,
            signerName: customer.contactName,
            signerEmail: customer.email,
            signerIp: null,
            signedAt: contract.signed_at,
            signatureHash: contract.signature_hash,
            signatureImage: null,
          },
          org: brandedStudio,
        }),
      ),
      projectPdf("Packaging concepts v1"),
      projectPdf("Creative brief"),
      projectPdf("Print proof"),
      projectPdf("Carton dieline"),
    ]);

  const documents = new Map([
    [`invoices-pdf/${a.id}/${a.invoice}/invoice.pdf`, invoicePdf],
    [`contracts-pdf/${a.id}/${a.contract}/signed.pdf`, contractPdf],
    [`project-files/${storagePath(a)}`, concepts],
  ]);

  await isolationPool.begin(async (sql) => {
    await sql`UPDATE file_versions SET size = ${concepts.length} WHERE id = ${a.version}`;
    for (const [projectId, name, file, bytes] of [
      [a.project, "Creative brief.pdf", "creative-brief.pdf", brief],
      [a.project, "Print proof.pdf", "print-proof.pdf", proof],
      [reviewProjectId, "Carton dieline.pdf", "carton-dieline.pdf", dieline],
    ] as const) {
      const path = `${a.id}/${projectId}/${file}`;
      const [asset] = await sql`
        SELECT id FROM assets WHERE project_id = ${projectId} AND name = ${name}
      `;
      if (!asset) throw new Error(`Demo asset is missing: ${name}`);
      const version = randomUUID();
      await sql`INSERT INTO file_versions (id, org_id, asset_id, version_number, storage_path, size, uploaded_by)
        VALUES (${version}, ${a.id}, ${asset.id}, 1, ${path}, ${bytes.length}, ${a.owner})`;
      await sql`UPDATE assets SET current_version_id = ${version} WHERE id = ${asset.id}`;
      await sql`INSERT INTO storage.objects (bucket_id, name) VALUES ('project-files', ${path})`;
      documents.set(`project-files/${path}`, bytes);
    }
  });

  const prefix = "/storage/v1/object/sign/";
  const tokens = new Map(
    [...documents.keys()].map((key) => [key, randomUUID()]),
  );
  return (request: IncomingMessage, response: ServerResponse) => {
    if (!request.url?.startsWith(prefix)) return false;
    const url = new URL(request.url, appOrigin);
    const key = url.pathname.slice(prefix.length);
    const token = tokens.get(key);
    const bytes = documents.get(key);

    response.setHeader("Access-Control-Allow-Origin", appOrigin);
    response.setHeader("Cache-Control", "private, no-store");
    if (!token || !bytes) {
      response.statusCode = 404;
      response.end(JSON.stringify({ message: "Unknown demo object" }));
    } else if (
      request.method === "POST" &&
      (request.headers.authorization === "Bearer portal-fixture" ||
        (key.startsWith("project-files/") &&
          projectViewerTokens.some(
            (token) => request.headers.authorization === `Bearer ${token}`,
          )))
    ) {
      response.end(
        JSON.stringify({ signedURL: `/object/sign/${key}?token=${token}` }),
      );
    } else if (
      request.method === "GET" &&
      url.searchParams.get("token") === token
    ) {
      response.setHeader("Content-Type", "application/pdf");
      response.end(bytes);
    } else {
      response.statusCode = 403;
      response.end(JSON.stringify({ message: "Invalid demo storage request" }));
    }
    return true;
  };
}
