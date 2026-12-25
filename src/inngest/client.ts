import { Inngest } from "inngest";

export const inngest = new Inngest({
  id: "clientspace",
  eventKey: process.env.INNGEST_EVENT_KEY,
});

/** Send or recover a signed-contract event using the same deduplication key. */
export function enqueueSignedContract(contractId: string, orgId: string) {
  return inngest.send({
    id: `contract-signed:${contractId}`,
    name: "contracts/signed",
    data: { contractId, orgId },
  });
}
