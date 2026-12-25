import { Inngest } from "inngest";

export const inngest = new Inngest({
  id: "clientspace",
  eventKey: process.env.INNGEST_EVENT_KEY,
});

/** Use one deduplication key for initial delivery and all recovery paths. */
export function signedContractEvent(contractId: string, orgId: string) {
  return {
    id: `contract-signed:${contractId}`,
    name: "contracts/signed" as const,
    data: { contractId, orgId },
  };
}

/** Dispatch signed contract processing after the signature transaction commits. */
export function enqueueSignedContract(contractId: string, orgId: string) {
  return inngest.send(signedContractEvent(contractId, orgId));
}
