import type { SupabaseClient } from "@supabase/supabase-js";

export function subscribeToFileChanges(
  supabase: Pick<SupabaseClient, "channel">,
  orgId: string,
  invalidate: (input?: { projectId: string }) => void,
) {
  return supabase
    .channel(`realtime:org-${orgId}-files`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "assets",
        filter: `org_id=eq.${orgId}`,
      },
      (payload) => {
        const projectId =
          "project_id" in payload.new &&
          typeof payload.new.project_id === "string"
            ? payload.new.project_id
            : undefined;
        invalidate(projectId ? { projectId } : undefined);
      },
    )
    .subscribe();
}
