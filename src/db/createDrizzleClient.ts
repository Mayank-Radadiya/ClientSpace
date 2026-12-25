// src/db/createDrizzleClient.ts
// ============================================================================
// PRD §10.2: Secure Drizzle Factory — Transaction-Based RLS Enforcement
// ============================================================================
//
// ⚠️ ARCHITECTURAL RULE: All database access outside of seed/migration scripts
//    MUST go through `withRLS()`. Direct usage of the bare `db` export is BANNED.
//
// Why a transaction wrapper and not a returned db instance?
// ────────────────────────────────────────────────────────
// `set_config('app.current_org_id', orgId, true)` is *transaction-local*.
// If we set it and return the db instance, the transaction ends immediately,
// and the next query will grab a fresh connection from the pool where the
// config is NULL — causing silent RLS data blocks.
//
// The `withRLS()` wrapper guarantees that `set_config` and all subsequent
// queries execute within the SAME transaction.
//
// Phase 2 Upgrade Path:
//   RLS policies will read `current_setting('app.current_org_id')` directly
//   for O(1) tenant checks, replacing inline org_memberships lookups.
// ============================================================================

import { db } from "./index";
import { resolveRequestContext } from "./requestContext";
import { withRLS, type SessionContext, type TransactionScope } from "./rls";
import { sql } from "drizzle-orm";

export { withRLS } from "./rls";
export { db } from "./index";

/**
 * Runs a trusted background operation as service_role without a user session.
 * The caller must constrain record access because this role bypasses RLS.
 */
export async function withSystemRLS<T>(
  callback: (tx: TransactionScope) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      SELECT
        set_config('role', 'service_role', true),
        set_config('app.current_org_id', '', true),
        set_config('app.current_user_id', '', true),
        set_config('request.jwt.claim.sub', '', true),
        set_config('request.jwt.claims', '{"role":"service_role"}', true)
    `);
    return callback(tx);
  });
}

function wrapQueryBuilder(builder: any, ctx: SessionContext): any {
  return new Proxy(builder, {
    get(target, prop, receiver) {
      if (prop === "then") {
        return (onfulfilled?: any, onrejected?: any) => {
          return withRLS(ctx, async (tx) => {
            target.session = (tx as any).session || tx;
            return target;
          }).then(onfulfilled, onrejected);
        };
      }
      if (prop === "execute") {
        return () => {
          return withRLS(ctx, async (tx) => {
            target.session = (tx as any).session || tx;
            return target.execute();
          });
        };
      }
      const value = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        return (...args: any[]) => {
          const nextBuilder = value.apply(target, args);
          return wrapQueryBuilder(nextBuilder, ctx);
        };
      }
      return value;
    },
  });
}

function wrapRelationalQuery(
  modelQueries: any,
  qProp: string,
  ctx: SessionContext,
): any {
  return new Proxy(modelQueries, {
    get(target, prop) {
      const method = target[prop as keyof typeof target];
      if (typeof method === "function") {
        return (...args: any[]) => {
          return withRLS(ctx, async (tx) => {
            const txModel = tx.query[qProp as keyof typeof tx.query];
            return (txModel as any)[prop](...args);
          });
        };
      }
      return Reflect.get(target, prop);
    },
  });
}

/**
 * Returns a secured, RLS-enforcing database client.
 * Uses ES Proxies to transparently wrap all queries in a transaction
 * where the active session context is injected.
 */
export async function createDrizzleClient(providedCtx?: SessionContext) {
  const ctx = providedCtx ?? (await resolveRequestContext());
  if (!ctx) {
    throw new Error("Unauthorized: No session context found");
  }

  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "query") {
        return new Proxy(target.query, {
          get(qTarget, qProp) {
            const modelQueries = qTarget[qProp as keyof typeof qTarget];
            return wrapRelationalQuery(modelQueries, qProp as string, ctx);
          },
        });
      }

      const value = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        return (...args: any[]) => {
          const result = value.apply(target, args);
          if (result && typeof result === "object") {
            return wrapQueryBuilder(result, ctx);
          }
          return result;
        };
      }
      return value;
    },
  });
}
