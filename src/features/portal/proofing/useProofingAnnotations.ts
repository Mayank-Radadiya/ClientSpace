import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { trpc } from "@/lib/trpc/client";
import {
  annotationSchema,
  isProofingChangeFor,
  PROOFING_CHANGE_EVENT,
  type Annotation,
} from "./types";

const snapshotSchema = z.array(annotationSchema);
const REFRESH_DELAY_MS = 250;

export function useProofingAnnotations(
  assetId: string,
  orgId: string,
  initialAnnotations: Annotation[],
) {
  const [annotations, setAnnotations] = useState(initialAnnotations);
  const confirmedRevision = useRef(0);
  const { client } = trpc.useUtils();

  useEffect(() => {
    const scope = { assetId, orgId };
    const supabase = createClient();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshing = false;
    let pending = false;

    async function refresh() {
      timer = undefined;
      refreshing = true;
      pending = false;
      const revision = confirmedRevision.current;

      try {
        const response = await client.comments.getAnnotationsForAsset.query(
          { assetId },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        // A query started before our own mutation committed may be stale.
        if (revision !== confirmedRevision.current) {
          pending = true;
          return;
        }
        const snapshot = snapshotSchema.safeParse(response);
        if (snapshot.success) setAnnotations(snapshot.data);
      } catch {
        // Keep the current pins if the authorized read fails.
      } finally {
        refreshing = false;
        if (pending) scheduleRefresh();
      }
    }

    function scheduleRefresh() {
      if (controller.signal.aborted) return;
      pending = true;
      if (!refreshing && timer === undefined) {
        timer = setTimeout(refresh, REFRESH_DELAY_MS);
      }
    }

    const channel = supabase
      .channel(`asset:${assetId}`)
      .on("broadcast", { event: PROOFING_CHANGE_EVENT }, (payload: unknown) => {
        if (isProofingChangeFor(payload, scope)) scheduleRefresh();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") scheduleRefresh();
      });

    return () => {
      controller.abort();
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [assetId, orgId, client]);

  function applyConfirmedChange(
    update: (current: Annotation[]) => Annotation[],
  ) {
    confirmedRevision.current += 1;
    setAnnotations(update);
  }

  return { annotations, applyConfirmedChange };
}
