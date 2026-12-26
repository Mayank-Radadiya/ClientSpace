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

function bindQuerySession(target: object, tx: TransactionScope): void {
  if (!Reflect.set(target, "session", tx._.session)) {
    throw new Error("Could not bind query to RLS transaction");
  }
}

function wrapQueryBuilder<T extends object>(
  builder: T,
  ctx: SessionContext,
): T {
  return new Proxy(builder, {
    get(target, prop, receiver) {
      if (prop === "then") {
        const then: Promise<unknown>["then"] = (onfulfilled, onrejected) => {
          return withRLS(ctx, async (tx) => {
            // Await the builder while the transaction-local RLS settings apply.
            bindQuerySession(target, tx);
            return target;
          }).then(onfulfilled, onrejected);
        };
        return then;
      }

      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        if (prop === "execute") {
          return () =>
            withRLS(ctx, async (tx): Promise<unknown> => {
              bindQuerySession(target, tx);
              return Reflect.apply(value, target, []);
            });
        }
        return (...args: unknown[]) => {
          const result: unknown = Reflect.apply(value, target, args);
          return result && typeof result === "object"
            ? wrapQueryBuilder(result, ctx)
            : result;
        };
      }
      return value;
    },
  });
}

type RelationalQueries = TransactionScope["query"];
type QueryModel = keyof RelationalQueries;

function wrapRelationalQuery(
  modelQueries: RelationalQueries[QueryModel],
  model: QueryModel,
  ctx: SessionContext,
) {
  return new Proxy(modelQueries, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        return (...args: unknown[]) => {
          return withRLS(ctx, async (tx): Promise<unknown> => {
            const txModel = tx.query[model];
            const method: unknown = Reflect.get(txModel, prop);
            if (typeof method !== "function") {
              throw new TypeError(
                `Unknown relational query method: ${String(prop)}`,
              );
            }
            return Reflect.apply(method, txModel, args);
          });
        };
      }
      return value;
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
          get(qTarget, prop, receiver) {
            if (typeof prop === "string" && Object.hasOwn(qTarget, prop)) {
              const model = prop as QueryModel;
              return wrapRelationalQuery(qTarget[model], model, ctx);
            }
            return Reflect.get(qTarget, prop, receiver);
          },
        });
      }

      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        return (...args: unknown[]) => {
          const result: unknown = Reflect.apply(value, target, args);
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
