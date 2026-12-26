import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { organizations, orgMemberships } from "@/db/schema";
import {
  addDomainToVercel,
  getDomainVerificationStatus,
  removeDomainFromVercel,
} from "@/lib/vercel/domains";
import { getAppOrigin } from "@/lib/app-url";
import { getRedis, getRedisKey } from "@/lib/redis";

const CNAME_TARGET = "cname.vercel-dns.com";
const MAX_DOMAIN_CHANGES_PER_DAY = 3;
const DAY_IN_SECONDS = 86_400;

const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(
    /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
    "Enter a hostname such as portal.youragency.com.",
  );

function requireDomainAdmin(role: string) {
  if (role !== "owner" && role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can manage the portal domain.",
    });
  }
}

const domainAdminProcedure = protectedProcedure.use(({ ctx, next }) => {
  requireDomainAdmin(ctx.role);
  return next();
});
const domainAdminMutation = rateLimitedProcedure.use(({ ctx, next }) => {
  requireDomainAdmin(ctx.role);
  return next();
});

async function reserveDomainQuota(orgId: string) {
  let reserved;
  try {
    if (
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN
    ) {
      throw new Error("Domain quota storage is not configured");
    }
    reserved = await getRedis().eval(
      `local count = tonumber(redis.call('GET', KEYS[1]) or '0')
       if redis.call('TTL', KEYS[1]) == -1 then
         redis.call('EXPIRE', KEYS[1], ARGV[2])
       end
       if count >= tonumber(ARGV[1]) then return 0 end
       if redis.call('INCR', KEYS[1]) == 1 then
         redis.call('EXPIRE', KEYS[1], ARGV[2])
       end
       return 1`,
      [getRedisKey(`domain:ratelimit:${orgId}`)],
      [MAX_DOMAIN_CHANGES_PER_DAY, DAY_IN_SECONDS],
    );
  } catch {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "The portal domain could not be connected right now. Try again.",
    });
  }

  if (reserved !== 1) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "You can connect up to three portal domains per day.",
    });
  }
}

function lockDomainHost(tx: TransactionScope, domain: string) {
  return tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`portal-domain-host:${domain}`}))`,
  );
}

async function reconcileNewRegistration(domain: string) {
  try {
    await withSystemRLS(async (tx) => {
      await lockDomainHost(tx, domain);
      // The write may have committed despite a connection error, or another
      // workspace may already have claimed the domain after a rollback.
      const binding = await tx.query.organizations.findFirst({
        where: eq(organizations.customDomain, domain),
        columns: { id: true },
      });
      if (binding) return;
      if (!(await removeDomainFromVercel(domain)).success) {
        throw new Error("Provider cleanup failed");
      }
    });
  } catch {
    console.error("[customDomain] Provider registration needs reconciliation", {
      domain,
    });
  }
}

function withDomainAdmin<T>(
  ctx: { userId: string; orgId: string },
  operation: (tx: TransactionScope) => Promise<T>,
) {
  // Organization UPDATE policies are owner-only. Check live membership before
  // any provider calls or organization writes, including for admins.
  return withSystemRLS(async (tx) => {
    const membership = await tx.query.orgMemberships.findFirst({
      where: and(
        eq(orgMemberships.userId, ctx.userId),
        eq(orgMemberships.orgId, ctx.orgId),
        inArray(orgMemberships.role, ["owner", "admin"]),
      ),
      columns: { userId: true },
    });
    if (!membership) throw new TRPCError({ code: "FORBIDDEN" });

    // Serialize DNS checks and mutations for this workspace so a late DNS
    // response cannot reactivate a removed domain.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`portal-domain-org:${ctx.orgId}`}))`,
    );

    return operation(tx);
  });
}

export const customDomainRouter = createTRPCRouter({
  getDomainSettings: domainAdminProcedure.query(async ({ ctx }) => {
    const org = await withRLS(ctx, (tx) =>
      tx.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: {
          plan: true,
          customDomain: true,
          customDomainVerified: true,
          customDomainStatus: true,
          customDomainError: true,
          customDomainVerifiedAt: true,
        },
      }),
    );
    if (!org) throw new TRPCError({ code: "NOT_FOUND" });
    return org;
  }),

  addCustomDomain: domainAdminMutation
    .input(z.object({ domain: domainSchema }).strict())
    .mutation(async ({ ctx, input: { domain } }) => {
      const appHost = new URL(getAppOrigin()).hostname;
      if (
        domain === appHost ||
        domain.endsWith(`.${appHost}`) ||
        /clientspace|vercel\.app|localhost|vercel-dns/.test(domain)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose a hostname you control for your client portal.",
        });
      }

      let createdRegistration = false;
      try {
        return await withDomainAdmin(ctx, async (tx) => {
          const org = await tx.query.organizations.findFirst({
            where: eq(organizations.id, ctx.orgId),
            columns: { plan: true, customDomain: true },
          });
          if (!org) throw new TRPCError({ code: "NOT_FOUND" });
          if (org.plan === "starter") {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "A Pro plan or higher is required for a portal domain.",
            });
          }
          if (org.customDomain) {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "Remove the current portal domain before connecting another.",
            });
          }

          // The schema has a non-unique domain index. Serialize claims for the
          // exact hostname across organizations before checking for duplicates.
          await lockDomainHost(tx, domain);
          const conflict = await tx.query.organizations.findFirst({
            where: and(
              eq(organizations.customDomain, domain),
              ne(organizations.id, ctx.orgId),
            ),
            columns: { id: true },
          });
          if (conflict) {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "This hostname is already configured by another workspace.",
            });
          }

          await reserveDomainQuota(ctx.orgId);
          const result = await addDomainToVercel(domain);
          if (result.conflict) {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "The hosting provider could not confirm this hostname for your portal.",
            });
          }
          if (!result.success) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "The portal domain could not be connected. Check the hostname and try again.",
            });
          }

          createdRegistration = result.created === true;
          const addedAt = new Date();
          await tx
            .update(organizations)
            .set({
              customDomain: domain,
              customDomainVerified: false,
              customDomainStatus: "pending",
              customDomainError: null,
              customDomainAddedAt: addedAt,
              customDomainVerifiedAt: null,
            })
            .where(
              and(
                eq(organizations.id, ctx.orgId),
                isNull(organizations.customDomain),
              ),
            );

          return { domain, cnameTarget: CNAME_TARGET, addedAt };
        });
      } catch (cause) {
        if (createdRegistration) await reconcileNewRegistration(domain);
        if (cause instanceof TRPCError) throw cause;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The portal domain could not be saved. Try again.",
          cause,
        });
      }
    }),

  checkDomainStatus: domainAdminMutation.mutation(async ({ ctx }) => {
    return withDomainAdmin(ctx, async (tx) => {
      const org = await tx.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: {
          customDomain: true,
          customDomainVerifiedAt: true,
        },
      });
      if (!org?.customDomain) return { status: "none" as const };

      const result = await getDomainVerificationStatus(org.customDomain);
      if (result.status === "error") {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: "The portal domain status could not be checked. Try again.",
        });
      }

      const verifiedAt = result.verified
        ? (org.customDomainVerifiedAt ?? new Date())
        : null;
      await tx
        .update(organizations)
        .set({
          customDomainVerified: result.verified,
          customDomainStatus: result.status,
          customDomainError: null,
          customDomainVerifiedAt: verifiedAt,
        })
        .where(eq(organizations.id, ctx.orgId));

      return {
        status: result.status,
        verifiedAt,
        cnameTarget: result.cnameTarget ?? CNAME_TARGET,
        txtRecord: result.txtRecord,
      };
    });
  }),

  removeCustomDomain: domainAdminMutation.mutation(async ({ ctx }) => {
    return withDomainAdmin(ctx, async (tx) => {
      const org = await tx.query.organizations.findFirst({
        where: eq(organizations.id, ctx.orgId),
        columns: { customDomain: true },
      });
      if (!org?.customDomain) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No portal domain is configured.",
        });
      }

      await lockDomainHost(tx, org.customDomain);
      if (!(await removeDomainFromVercel(org.customDomain)).success) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: "The portal domain could not be removed. Try again.",
        });
      }
      await tx
        .update(organizations)
        .set({
          customDomain: null,
          customDomainVerified: false,
          customDomainStatus: "none",
          customDomainError: null,
          customDomainAddedAt: null,
          customDomainVerifiedAt: null,
        })
        .where(eq(organizations.id, ctx.orgId));
      return { success: true };
    });
  }),
});
