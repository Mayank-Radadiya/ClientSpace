import { enqueueSignedContract } from "@/inngest/client";

/** Request processing for a committed signature, with scheduled retries on failure. */
export async function dispatchSignedContractProcessing(
  contractId: string,
  orgId: string,
): Promise<void> {
  try {
    await enqueueSignedContract(contractId, orgId);
  } catch {
    console.error("Failed to enqueue signed contract processing");
  }
}
