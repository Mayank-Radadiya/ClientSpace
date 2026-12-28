export function WorkspaceAccessDenied({ action }: { action: string }) {
  return (
    <div className="space-y-2">
      <h1 className="text-foreground text-2xl font-semibold tracking-tight">
        Access denied
      </h1>
      <p className="text-muted-foreground text-sm">
        Only workspace owners and admins can {action}.
      </p>
    </div>
  );
}
