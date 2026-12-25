import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { contracts } from "@/db/schema";
import {
  hashSigningToken,
  signingTokenSchema,
} from "@/lib/contracts/signing-token";

/** Reveal only the completion state of a contract bound to this signing link. */
export async function getSigningStatus(
  token: string,
): Promise<"signed" | "pending" | "invalid"> {
  const parsed = signingTokenSchema.safeParse(token);
  if (!parsed.success) return "invalid";

  const match = await withSystemRLS((tx) =>
    tx.query.contracts.findFirst({
      columns: { status: true },
      where: and(
        eq(contracts.signingToken, hashSigningToken(parsed.data)),
        or(
          eq(contracts.status, "signed"),
          and(
            inArray(contracts.status, ["sent", "viewed"]),
            gt(contracts.signingTokenExpiresAt, sql`clock_timestamp()`),
          ),
        ),
      ),
    }),
  );

  if (match?.status === "signed") return "signed";
  if (match?.status === "sent" || match?.status === "viewed") return "pending";
  return "invalid";
}
