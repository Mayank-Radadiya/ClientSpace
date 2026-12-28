import { and, asc, eq, exists, isNotNull, isNull, or, sql } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import {
  clients,
  contracts,
  organizations,
  orgMemberships,
  users,
} from "@/db/schema";
import { inngest, signedContractEvent } from "@/inngest/client";

export const retryIncompleteSignedContracts = inngest.createFunction(
  { id: "contracts-retry-incomplete-signed", retries: 2 },
  { cron: "15 * * * *" },
  async ({ event, step }) => {
    const incomplete = await step.run("find-incomplete-signed-contracts", () =>
      withSystemRLS(async (tx) => {
        const select = { id: contracts.id, orgId: contracts.orgId };
        const order = [asc(contracts.signedAt), asc(contracts.id)];
        const signed = and(
          sql`${contracts.status} = 'signed'`,
          isNotNull(contracts.signedAt),
        );
        const hasClient = exists(
          tx
            .select({ id: clients.id })
            .from(clients)
            .where(
              and(
                eq(clients.id, contracts.clientId),
                eq(clients.orgId, contracts.orgId),
                eq(clients.status, "active"),
              ),
            ),
        );
        const hasOwner = exists(
          tx
            .select({ id: organizations.id })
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
            .where(eq(organizations.id, contracts.orgId)),
        );

        // Keep the notification scan aligned with the signed-notifications partial index.
        const emailPending = or(
          isNull(contracts.signedClientEmailSentAt),
          isNull(contracts.signedAgencyEmailSentAt),
        );
        const withPendingEmail = await tx
          .select(select)
          .from(contracts)
          .where(
            and(
              signed,
              emailPending,
              or(
                and(isNull(contracts.signedClientEmailSentAt), hasClient),
                and(isNull(contracts.signedAgencyEmailSentAt), hasOwner),
              ),
            ),
          )
          .orderBy(...order)
          .limit(200);
        const withoutPdf = await tx
          .select(select)
          .from(contracts)
          .where(
            and(signed, or(isNull(contracts.pdfUrl), eq(contracts.pdfUrl, ""))),
          )
          .orderBy(...order)
          .limit(200);

        return [
          ...new Map(
            [...withPendingEmail, ...withoutPdf].map((record) => [
              record.id,
              record,
            ]),
          ).values(),
        ];
      }),
    );

    if (incomplete.length > 0) {
      // The signing event's ID still deduplicates initial delivery. Each cron tick
      // needs its own ID so Inngest can start recovery once that run has failed.
      const attempt = event.id ?? event.ts;
      await step.run("redispatch-signed-contracts", () =>
        inngest.send(
          incomplete.map(({ id, orgId }) => {
            const original = signedContractEvent(id, orgId);
            return { ...original, id: `${original.id}:recovery:${attempt}` };
          }),
        ),
      );
    }

    return { ok: true, retried: incomplete.length };
  },
);
