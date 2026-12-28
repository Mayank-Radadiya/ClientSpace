import { NonRetriableError } from "inngest";
import { renderToBuffer } from "@react-pdf/renderer";
import { and, eq, isNull, or } from "drizzle-orm";
import { inngest } from "@/inngest/client";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { contracts, organizations, orgMemberships, users } from "@/db/schema";
import { ContractPDF } from "@/features/contracts/components/ContractPDF";
import { ContractSignedAgencyNotification } from "@/emails/ContractSignedAgencyNotification";
import { ContractSignedClientCopy } from "@/emails/ContractSignedClientCopy";
import {
  readDocumentSnapshot,
  SIGNING_HASH_VERSION,
  verifyContractSignatureHash,
} from "@/lib/contracts/signing-hash";
import { contractPdfTextRuns } from "@/lib/contracts/contract-document";
import { isSignaturePng } from "@/lib/contracts/signature-png";
import { getResend } from "@/lib/resend/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolvePrivateDocument } from "@/lib/storage/private-documents";

export const processSignedContract = inngest.createFunction(
  {
    id: "contracts-process-signed",
    retries: 3,
    concurrency: [
      { limit: 5, key: "event.data.orgId" },
      { limit: 1, key: "event.data.contractId" },
    ],
    onFailure: ({ event }) => {
      const { contractId, orgId } = event.data.event.data;
      console.error(
        "[contracts] Signed contract processing exhausted its retries",
        { contractId, orgId },
      );
    },
  },
  { event: "contracts/signed" },
  async ({ event, step }) => {
    const { contractId, orgId } = event.data;
    const contractScope = and(
      eq(contracts.id, contractId),
      eq(contracts.orgId, orgId),
      eq(contracts.status, "signed"),
    );
    const from =
      process.env.DEFAULT_FROM_EMAIL ??
      process.env.CONTRACTS_FROM_EMAIL ??
      "ClientSpace <hello@clientspace.qzz.io>";

    const contract = await step.run("load-signed-evidence", async () => {
      return withSystemRLS(async (tx) => {
        const record = await tx.query.contracts.findFirst({
          where: contractScope,
          columns: {
            id: true,
            pdfUrl: true,
            title: true,
            bodyHtml: true,
            bodyPlainText: true,
            documentSnapshot: true,
            signedAt: true,
            signerName: true,
            signerEmail: true,
            signerIp: true,
            signatureHash: true,
            signatureImageUrl: true,
            signingHashVersion: true,
          },
          with: {
            organization: { columns: { name: true, logoUrl: true } },
          },
        });

        if (!record?.signedAt || !record.organization)
          throw new NonRetriableError("Signed contract not found");
        return { ...record, signedAt: record.signedAt.toISOString() };
      });
    });

    const existingPdf = contract.pdfUrl
      ? resolvePrivateDocument(
          "contracts-pdf",
          contract.pdfUrl,
          orgId,
          contractId,
        )
      : null;
    if (contract.pdfUrl && !existingPdf) {
      throw new NonRetriableError("Invalid signed contract PDF reference");
    }
    const pdfKey =
      existingPdf?.key ?? `${orgId}/${contractId}/signed-contract.pdf`;

    if (
      contract.signingHashVersion === SIGNING_HASH_VERSION &&
      verifyContractSignatureHash({
        ...contract,
        contractId,
        signedAt: new Date(contract.signedAt),
      }) !== "verified"
    ) {
      throw new NonRetriableError(
        "Signed contract evidence failed its integrity check",
      );
    }
    const document = contract.documentSnapshot
      ? readDocumentSnapshot(contract.documentSnapshot)
      : contract;

    if (!existingPdf) {
      await step.run("render-and-store-private-pdf", async () => {
        const supabase = createAdminClient();
        let signatureImage: { data: Buffer; format: "png" } | null = null;
        if (contract.signatureImageUrl) {
          const object = resolvePrivateDocument(
            "signatures",
            contract.signatureImageUrl,
            orgId,
            contractId,
          );
          if (!object)
            throw new NonRetriableError("Invalid signature image reference");
          const { data, error } = await supabase.storage
            .from(object.bucket)
            .download(object.key);
          if (error || !data)
            throw new Error("Failed to retrieve signature image");
          const bytes = Buffer.from(await data.arrayBuffer());
          if (!isSignaturePng(bytes))
            throw new NonRetriableError("Invalid signature image");
          signatureImage = { data: bytes, format: "png" };
        }

        const pdf = await renderToBuffer(
          ContractPDF({
            contract: {
              id: contract.id,
              title: document.title,
              bodyPlainText: document.bodyPlainText,
              bodyRuns: contractPdfTextRuns(document.bodyHtml ?? ""),
              signerName: contract.signerName ?? "",
              signerEmail: contract.signerEmail ?? "",
              signerIp: contract.signerIp,
              signedAt: contract.signedAt,
              signatureHash: contract.signatureHash ?? "",
              signatureImage,
            },
            org: contract.organization,
          }),
        );
        const { error } = await supabase.storage
          .from("contracts-pdf")
          .upload(pdfKey, pdf, {
            contentType: "application/pdf",
            cacheControl: "0",
            upsert: true,
          });
        if (error) throw new Error("Failed to store signed contract PDF");
      });

      await step.run("save-private-pdf-reference", async () => {
        await withSystemRLS(async (tx) => {
          await tx
            .update(contracts)
            .set({ pdfUrl: pdfKey, updatedAt: new Date() })
            .where(
              and(
                contractScope,
                or(isNull(contracts.pdfUrl), eq(contracts.pdfUrl, "")),
              ),
            );
        });
      });
    }

    const pdfUrl = new URL(
      `/api/contracts/${contractId}/pdf`,
      process.env.NEXT_PUBLIC_APP_URL,
    ).href;

    const readDeliveryState = () =>
      withSystemRLS((tx) =>
        tx.query.contracts.findFirst({
          where: contractScope,
          columns: {
            signedClientEmailSentAt: true,
            signedAgencyEmailSentAt: true,
          },
          with: {
            client: { columns: { email: true, orgId: true, status: true } },
          },
        }),
      );

    async function recordDelivery(recipient: "client" | "agency") {
      const clientCopy = recipient === "client";
      const column = clientCopy
        ? contracts.signedClientEmailSentAt
        : contracts.signedAgencyEmailSentAt;
      const sentAt = new Date();
      await withSystemRLS(async (tx) => {
        await tx
          .update(contracts)
          .set(
            clientCopy
              ? { signedClientEmailSentAt: sentAt }
              : { signedAgencyEmailSentAt: sentAt },
          )
          .where(and(contractScope, isNull(column)));
      });
    }

    await Promise.all([
      step.run("send-client-email", async () => {
        const delivery = await readDeliveryState();
        if (
          !delivery ||
          delivery.signedClientEmailSentAt ||
          !delivery.client?.email ||
          delivery.client.orgId !== orgId ||
          delivery.client.status !== "active"
        )
          return;
        // A signing-link recipient may have no portal account, so include their copy.
        const { data, error: downloadError } = await createAdminClient()
          .storage.from("contracts-pdf")
          .download(pdfKey);
        if (downloadError || !data)
          throw new Error("Failed to retrieve signed contract PDF");
        const { error } = await getResend().emails.send(
          {
            from,
            to: delivery.client.email,
            subject: `Your signed copy: ${document.title}`,
            attachments: [
              {
                filename: "signed-contract.pdf",
                content: Buffer.from(await data.arrayBuffer()),
              },
            ],
            react: ContractSignedClientCopy({
              contractTitle: document.title,
              signerName: contract.signerName ?? "there",
              signedAt: new Date(contract.signedAt).toLocaleDateString(
                "en-US",
                {
                  dateStyle: "long",
                },
              ),
              pdfUrl,
              orgName: contract.organization.name,
            }),
          },
          { idempotencyKey: `contract-signed-${contractId}-client` },
        );
        if (error)
          throw new Error("Failed to email the signed contract to the client");
        await recordDelivery("client");
      }),
      step.run("send-agency-email", async () => {
        const delivery = await readDeliveryState();
        if (!delivery || delivery.signedAgencyEmailSentAt) return;
        const [owner] = await withSystemRLS((tx) =>
          tx
            .select({ email: users.email })
            .from(organizations)
            .innerJoin(
              orgMemberships,
              and(
                eq(orgMemberships.orgId, organizations.id),
                eq(orgMemberships.userId, organizations.ownerId),
                eq(orgMemberships.role, "owner"),
              ),
            )
            .innerJoin(users, eq(users.id, orgMemberships.userId))
            .where(eq(organizations.id, orgId))
            .limit(1),
        );
        if (!owner?.email) return;
        const { error } = await getResend().emails.send(
          {
            from,
            to: owner.email,
            subject: `${contract.signerName ?? "Client"} signed: ${document.title}`,
            react: ContractSignedAgencyNotification({
              contractTitle: document.title,
              contractId,
              signerName: contract.signerName ?? "Client",
              signerEmail: contract.signerEmail ?? "",
              signerIp: contract.signerIp ?? "—",
              signedAt: new Date(contract.signedAt).toLocaleString("en-US", {
                dateStyle: "long",
                timeStyle: "short",
              }),
              signatureHash: contract.signatureHash ?? "",
              pdfUrl,
              orgName: contract.organization.name,
            }),
          },
          { idempotencyKey: `contract-signed-${contractId}-agency` },
        );
        if (error)
          throw new Error(
            "Failed to email the agency about the signed contract",
          );
        await recordDelivery("agency");
      }),
    ]);

    return { ok: true, contractId };
  },
);
