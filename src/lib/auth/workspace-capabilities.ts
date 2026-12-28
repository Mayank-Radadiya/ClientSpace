/** Workspace settings and reports are managed by owners and admins. */
export function canManageWorkspace(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}
