/** Resolves request identity lazily for callers that omit explicit RLS context. */
export async function resolveRequestContext() {
  const { getSessionContext } = await import("@/lib/auth/session");
  return getSessionContext();
}
