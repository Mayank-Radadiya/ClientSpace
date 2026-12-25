/** Tag cached data that depends on active client access to an organization. */
export function clientAccessCacheTag(orgId: string) {
  return `org-${orgId}-client-access`;
}
