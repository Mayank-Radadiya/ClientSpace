import { useState, useEffect, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { trpc } from "@/lib/trpc/client";
import { hydrateMilestone } from "../../lib/milestone-record";
import type { Milestone } from "../types";

export function useProjectDetail({
  projectId,
  orgId,
  initialMilestones,
}: {
  projectId: string;
  orgId: string;
  initialMilestones: Milestone[];
}) {
  const utils = trpc.useUtils();
  const milestoneQuery = trpc.milestones.list.useQuery({ projectId });
  const milestones = useMemo(
    () => milestoneQuery.data?.map(hydrateMilestone) ?? initialMilestones,
    [milestoneQuery.data, initialMilestones],
  );
  const [supabase] = useState(createClient);

  useEffect(() => {
    const channel = supabase
      .channel(`project-milestones:${orgId}:${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "milestones",
          filter: `project_id=eq.${projectId}`,
        },
        () => void utils.milestones.list.invalidate({ projectId }),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [projectId, orgId, supabase, utils]);

  return { milestones, milestoneQuery };
}
