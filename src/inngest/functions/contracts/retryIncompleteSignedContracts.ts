import { and, asc, eq, isNull, or } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { contracts } from "@/db/schema";
import { inngest, signedContractEvent } from "@/inngest/client";

export const retryIncompleteSignedContracts = inngest.createFunction(
  { id: "contracts-retry-incomplete-signed", retries: 2 },
  { cron: "15 * * * *" },
  async ({ step }) => {
    const incomplete = await step.run("find-signed-contracts-without-pdf", () =>
      withSystemRLS((tx) =>
        tx.query.contracts.findMany({
          // Contracts store their private object key in the legacy pdfUrl column.
          where: and(
            eq(contracts.status, "signed"),
            or(isNull(contracts.pdfUrl), eq(contracts.pdfUrl, "")),
          ),
          columns: { id: true, orgId: true },
          orderBy: [asc(contracts.signedAt), asc(contracts.id)],
          limit: 200,
        }),
      ),
    );

    if (incomplete.length > 0) {
      await step.run("redispatch-signed-contracts", () =>
        inngest.send(
          incomplete.map(({ id, orgId }) => signedContractEvent(id, orgId)),
        ),
      );
    }

    return { ok: true, retried: incomplete.length };
  },
);
