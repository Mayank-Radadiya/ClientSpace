// src/features/contracts/server/router.ts
// tRPC router for the contract management system (agency side).
//
// Security:
//   - All mutations are owner/admin only
//   - signingToken stores a SHA-256 digest. Security model: "link = consent"
//   - Status regressions (e.g. signed → sent) are rejected with FORBIDDEN
//
// Performance:
//   - createDrizzleClient(ctx) is always called WITH ctx so it reuses the
//     already-resolved tRPC session and skips the redundant Supabase
//     auth.getUser() + membership DB query that (no-args) would trigger.

import { randomUUID } from "node:crypto";
import { createTRPCRouter, protectedProcedure, rateLimitedProcedure } from "@/lib/trpc/init";
import { TRPCError } from "@trpc/server";
import { createDrizzleClient, withSystemRLS } from "@/db/createDrizzleClient";
import { contracts, clients, organizations, projects } from "@/db/schema";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { ContractSigningRequest } from "@/emails/ContractSigningRequest";
import { getResend } from "@/lib/resend/server";
import {
  readDocumentSnapshot,
  verifyContractSignatureHash,
} from "@/lib/contracts/signing-hash";
import {
  canonicalSigningSnapshot,
  sanitizeContractHtml,
  signingDocumentRelations,
} from "@/lib/contracts/contract-document";
import { hashSigningToken } from "@/lib/contracts/signing-token";
import {
  createShortLivedSignedUrl,
  PRIVATE_DOCUMENT_TTL_SECONDS,
  resolvePrivateDocument,
} from "@/lib/storage/private-documents";
import {
  createContractSchema,
  updateContractSchema,
  listContractsSchema,
  contractIdSchema,
  sendContractSchema,
  voidContractSchema,
  htmlToPlainText,
} from "../schemas";

export const contractsRouter = createTRPCRouter({
  /** List all contracts for the org, optionally filtered by project or client. */
  list: protectedProcedure
    .input(listContractsSchema)
    .query(async ({ ctx, input }) => {
      const db = await createDrizzleClient(ctx); // ← ctx: reuses resolved session

      const rows = await db.query.contracts.findMany({
        where: and(
          eq(contracts.orgId, ctx.orgId),
          input.projectId ? eq(contracts.projectId, input.projectId) : undefined,
          input.clientId ? eq(contracts.clientId, input.clientId) : undefined,
          input.status ? eq(contracts.status, input.status) : undefined,
        ),
        columns: {
          id: true,
          title: true,
          status: true,
          clientId: true,
          projectId: true,
          createdAt: true,
          signedAt: true,
          viewedAt: true,
          updatedAt: true,
        },
        with: {
          client: { columns: { id: true, contactName: true, companyName: true, email: true } },
          project: { columns: { id: true, name: true } },
        },
        orderBy: [desc(contracts.createdAt)],
      });

      return rows;
    }),

  /** Get a single contract by ID. Enforces org isolation. */
  getById: protectedProcedure
    .input(contractIdSchema)
    .query(async ({ ctx, input }) => {
      const db = await createDrizzleClient(ctx);

      const contract = await db.query.contracts.findFirst({
        where: and(
          eq(contracts.id, input.contractId),
          eq(contracts.orgId, ctx.orgId),
        ),
        columns: { signingToken: false },
        with: {
          client: { columns: { id: true, contactName: true, companyName: true, email: true } },
          project: { columns: { id: true, name: true, startDate: true } },
        },
      });

      if (!contract) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contract not found." });
      }

      const organization = await db.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: { id: true, name: true, logoUrl: true },
      });
      const { signatureImageUrl, ...details } = contract;
      const canReadEvidence = ctx.role === "owner" || ctx.role === "admin";
      const signature =
        canReadEvidence &&
        resolvePrivateDocument(
          "signatures",
          signatureImageUrl,
          ctx.orgId,
          contract.id,
        );
      const signatureIntegrity = verifyContractSignatureHash({
        ...details,
        contractId: contract.id,
      });
      const storedDocument =
        contract.documentSnapshot && signatureIntegrity !== "tampered"
          ? readDocumentSnapshot(contract.documentSnapshot)
          : contract;
      return {
        ...details,
        organization: organization ?? null,
        bodyHtml: sanitizeContractHtml(storedDocument.bodyHtml),
        pdfUrl:
          canReadEvidence && contract.status === "signed"
            ? `/api/contracts/${contract.id}/pdf`
            : null,
        signatureImageUrl: signature
          ? await createShortLivedSignedUrl({
              ...signature,
              expiresInSeconds: PRIVATE_DOCUMENT_TTL_SECONDS,
            }).catch(() => null)
          : null,
        signatureIntegrity,
      };
    }),

  /** Create a new contract draft. Owner/admin only. */
  create: rateLimitedProcedure
    .input(createContractSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role !== "owner" && ctx.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins and Owners can create contracts.",
        });
      }

      const db = await createDrizzleClient(ctx);

      // Verify client belongs to this org
      const client = await db.query.clients.findFirst({
        where: and(eq(clients.id, input.clientId), eq(clients.orgId, ctx.orgId)),
        columns: { id: true },
      });
      if (!client) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Client not found." });
      }

      // Verify project (if provided) belongs to this org
      if (input.projectId) {
        const project = await db.query.projects.findFirst({
          where: and(eq(projects.id, input.projectId), eq(projects.orgId, ctx.orgId)),
          columns: { id: true },
        });
        if (!project) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
        }
      }

      return withSystemRLS(async (tx) => {
        const [newContract] = await tx
          .insert(contracts)
          .values({
            orgId: ctx.orgId,
            clientId: input.clientId,
            projectId: input.projectId ?? null,
            title: input.title,
            bodyHtml: input.bodyHtml,
            bodyPlainText: htmlToPlainText(input.bodyHtml),
            status: "draft",
          })
          .returning({ id: contracts.id });
        return newContract!;
      });
    }),

  /** Update a draft contract's content or title. Owner/admin only. */
  update: rateLimitedProcedure
    .input(updateContractSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role !== "owner" && ctx.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins and Owners can update contracts.",
        });
      }

      const db = await createDrizzleClient(ctx);

      const existing = await db.query.contracts.findFirst({
        where: and(
          eq(contracts.id, input.contractId),
          eq(contracts.orgId, ctx.orgId),
        ),
        columns: { id: true, status: true },
      });

      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contract not found." });
      }

      if (existing.status !== "draft") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only draft contracts can be edited.",
        });
      }

      const updateData: Record<string, unknown> = { updatedAt: new Date() };
      if (input.title !== undefined) updateData.title = input.title;
      if (input.bodyHtml !== undefined) {
        updateData.bodyHtml = input.bodyHtml;
        updateData.bodyPlainText = htmlToPlainText(input.bodyHtml);
      }

      const [updated] = await withSystemRLS((tx) =>
        tx
          .update(contracts)
          .set(updateData)
          .where(
            and(
              eq(contracts.id, input.contractId),
              eq(contracts.orgId, ctx.orgId),
              eq(contracts.status, "draft"),
            ),
          )
          .returning({ id: contracts.id }),
      );
      if (!updated)
        throw new TRPCError({
          code: "CONFLICT",
          message: "The contract has already been sent.",
        });

      return {
        ok: true,
        bodyHtml:
          input.bodyHtml === undefined
            ? undefined
            : sanitizeContractHtml(input.bodyHtml),
      };
    }),

  /**
   * Send a contract to the client for signing.
   * Stores the token digest and sends the raw signing link directly to the client.
   * Owner/admin only.
   */
  sendToClient: rateLimitedProcedure
    .input(sendContractSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role !== "owner" && ctx.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins and Owners can send contracts.",
        });
      }

      const db = await createDrizzleClient(ctx);

      const contract = await db.query.contracts.findFirst({
        where: and(
          eq(contracts.id, input.contractId),
          eq(contracts.orgId, ctx.orgId),
        ),
        columns: {
          id: true,
          status: true,
          title: true,
          bodyHtml: true,
          bodyPlainText: true,
        },
        with: {
          client: {
            columns: {
              email: true,
              contactName: true,
              companyName: true,
              orgId: true,
              status: true,
            },
          },
          project: signingDocumentRelations.project,
        },
      });

      if (!contract) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contract not found." });
      }

      if (contract.status !== "draft") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Cannot send a contract with status '${contract.status}'. Only drafts can be sent.`,
        });
      }

      if (
        !contract.client?.email ||
        contract.client.orgId !== ctx.orgId ||
        contract.client.status !== "active"
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An active client with an email address is required.",
        });
      }

      const organization = await db.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: signingDocumentRelations.organization.columns,
      });
      const documentSnapshot = canonicalSigningSnapshot({
        ...contract,
        organization,
      });
      const { bodyPlainText } = readDocumentSnapshot(documentSnapshot);
      if (
        /\{\{(?:client_name|project_name|contract_value|start_date|agency_name)\}\}/.test(
          bodyPlainText,
        )
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Fill in the remaining contract placeholders before sending.",
        });
      }

      const rawToken = randomUUID();
      const signingUrl = new URL(
        `/sign/${rawToken}`,
        process.env.NEXT_PUBLIC_APP_URL,
      ).href;
      const signingToken = hashSigningToken(rawToken);
      const expiresInDays = 30;
      const sentAt = new Date();
      const signingTokenExpiresAt = new Date(
        sentAt.getTime() + expiresInDays * 24 * 60 * 60 * 1000,
      );
      const contractScope = and(
        eq(contracts.id, input.contractId),
        eq(contracts.orgId, ctx.orgId),
      );
      // Contract write policies grant team reads only. Keep the service write scoped to this draft.
      const [issued] = await withSystemRLS((tx) =>
        tx
          .update(contracts)
          .set({
            status: "sent",
            signingToken,
            signingTokenExpiresAt,
            documentSnapshot,
            updatedAt: sentAt,
          })
          .where(
            and(
              contractScope,
              eq(contracts.status, "draft"),
              eq(contracts.title, contract.title),
              eq(contracts.bodyHtml, contract.bodyHtml),
              eq(contracts.bodyPlainText, contract.bodyPlainText),
            ),
          )
          .returning({ id: contracts.id }),
      );

      if (!issued)
        throw new TRPCError({
          code: "CONFLICT",
          message: "The draft changed. Refresh and try again.",
        });

      const orgName = organization?.name ?? "Your partner";
      try {
        const { error } = await getResend().emails.send({
          from:
            process.env.DEFAULT_FROM_EMAIL ??
            process.env.CONTRACTS_FROM_EMAIL ??
            "ClientSpace <hello@clientspace.qzz.io>",
          to: contract.client.email,
          subject: `${orgName} sent you a contract: ${contract.title}`,
          react: ContractSigningRequest({
            contractTitle: contract.title,
            clientName:
              contract.client.companyName ??
              contract.client.contactName ??
              "there",
            orgName,
            signingUrl,
            expiresInDays,
          }),
        });
        if (!error) return { ok: true, signingUrl, emailDelivered: true };
      } catch {
        // The provider may include the link in its error data.
      }

      const [restored] = await withSystemRLS((tx) =>
        tx
          .update(contracts)
          .set({
            status: "draft",
            signingToken: null,
            signingTokenExpiresAt: null,
            documentSnapshot: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              contractScope,
              eq(contracts.signingToken, signingToken),
              eq(contracts.status, "sent"),
              isNull(contracts.viewedAt),
            ),
          )
          .returning({ id: contracts.id }),
      );
      if (restored) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message:
            "The email could not be sent. Try sending the contract again.",
        });
      }

      // The digest is service-only, including comparisons after a delivery race.
      const current = await withSystemRLS((tx) =>
        tx.query.contracts.findFirst({
          where: and(
            contractScope,
            eq(contracts.signingToken, signingToken),
            inArray(contracts.status, ["viewed", "signed"]),
          ),
          columns: { id: true },
        }),
      );
      if (!current)
        throw new TRPCError({
          code: "CONFLICT",
          message: "The signing link is no longer active.",
        });
      return { ok: true, signingUrl, emailDelivered: false };
    }),

  /**
   * Void a sent (but not yet signed) contract.
   * Status: 'sent' | 'viewed' → 'expired'. Cannot void signed contracts.
   */
  voidContract: rateLimitedProcedure
    .input(voidContractSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role !== "owner" && ctx.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only Admins and Owners can void contracts.",
        });
      }

      const db = await createDrizzleClient(ctx);

      const contract = await db.query.contracts.findFirst({
        where: and(
          eq(contracts.id, input.contractId),
          eq(contracts.orgId, ctx.orgId),
        ),
        columns: { id: true, status: true },
      });

      if (!contract) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Contract not found." });
      }

      const voidableStatuses = ["sent", "viewed"];
      if (!voidableStatuses.includes(contract.status)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Cannot void a contract with status '${contract.status}'. Only sent or viewed contracts can be voided.`,
        });
      }

      const [voided] = await withSystemRLS((tx) =>
        tx
          .update(contracts)
          .set({
            status: "expired",
            signingToken: null,
            signingTokenExpiresAt: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(contracts.id, input.contractId),
              eq(contracts.orgId, ctx.orgId),
              inArray(contracts.status, ["sent", "viewed"]),
            ),
          )
          .returning({ id: contracts.id }),
      );
      if (!voided)
        throw new TRPCError({
          code: "CONFLICT",
          message: "The contract is no longer awaiting signature.",
        });

      return { ok: true };
    }),
});
