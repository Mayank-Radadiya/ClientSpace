import { count, eq, sql } from "drizzle-orm";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import {
  clients,
  invitations,
  organizations,
  orgMemberships,
} from "@/db/schema";
import type { OnboardClientInput } from "../schemas";
import { generateSlug } from "../utils/slug";
import { setActiveOrg } from "@/lib/auth/orgSwitcher";

const POSTGRES_UNIQUE_VIOLATION_CODE = "23505";

/**
 * Inserts a new client into the database under the specified organization.
 */
export async function createClientInDb(
  userId: string,
  orgId: string,
  clientData: OnboardClientInput,
  invitationData?: {
    tokenHash: string;
    expiresAt: Date;
  },
) {
  try {
    return await withRLS({ userId, orgId }, async (tx) => {
      const clientCountRows = await tx
        .select({ totalClients: count() })
        .from(clients)
        .where(eq(clients.orgId, orgId));
      const totalClients = clientCountRows[0]?.totalClients ?? 0;

      const [newClient] = await tx
        .insert(clients)
        .values({
          orgId,
          companyName: clientData.companyName,
          contactName: clientData.contactName,
          email: clientData.email,
          status: "active", // Consider making this a default value at the DB schema level
        })
        .returning({ id: clients.id });

      if (newClient && invitationData) {
        await tx.insert(invitations).values({
          orgId,
          clientId: newClient.id,
          email: clientData.email.toLowerCase(),
          type: "client",
          tokenHash: invitationData.tokenHash,
          status: "pending",
          expiresAt: invitationData.expiresAt,
        });
      }

      const org = await tx.query.organizations.findFirst({
        where: eq(organizations.id, orgId),
        columns: { name: true },
      });

      return {
        isFirstClient: totalClients === 0,
        orgName: org?.name ?? "ClientSpace",
      };
    });
  } catch (err) {
    const fields = typeof err === "object" && err !== null ? err : {};
    console.error("[createClientInDb] Database error:", {
      error: err instanceof Error ? err.message : String(err),
      code: "code" in fields ? fields.code : undefined,
      detail: "detail" in fields ? fields.detail : undefined,
      constraint: "constraint" in fields ? fields.constraint : undefined,
      table: "table_name" in fields ? fields.table_name : undefined,
      userId,
      orgId,
    });
    throw err;
  }
}

export async function createOrganizationInDb(
  userId: string,
  name: string,
): Promise<{ id: string; slug: string }> {
  const slug = generateSlug(name);

  try {
    const result = await withSystemRLS(async (tx) => {
      // This internal helper receives the authenticated user ID from the server session.
      // Owner binding is service-only; all provider state uses database defaults.
      const [org] = await tx.execute<{ id: string }>(sql`
        INSERT INTO ${organizations} (name, slug, owner_id)
        VALUES (${name}, ${slug}, ${userId})
        RETURNING id
      `);

      if (!org) throw new Error("Organization insert returned no row");

      // 2. Assign Owner Membership
      await tx.insert(orgMemberships).values({
        userId,
        orgId: org.id,
        role: "owner",
      });

      return { id: org.id, slug };
    });

    // 3. Set active org cookie
    await setActiveOrg(result.id);

    return result;
  } catch (error) {
    // Safely check for Postgres unique constraint violation without `any`
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as Record<string, unknown>).code === POSTGRES_UNIQUE_VIOLATION_CODE
    ) {
      throw new Error("NAME_CONFLICT");
    }
    throw error;
  }
}
