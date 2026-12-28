"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";

const saveLabels = {
  idle: "",
  dirty: "Unsaved changes",
  saving: "Saving…",
  saved: "Saved ✓",
  error: "Failed to save",
};

export function TeamNotes({ projectId }: { projectId: string }) {
  const [isRevealed, setIsRevealed] = useState(false);
  const notes = trpc.projectNotes.get.useQuery(
    { projectId },
    { enabled: !!projectId },
  );

  return (
    <div className="flex flex-col gap-2">
      {!isRevealed ? (
        <button
          type="button"
          onClick={() => setIsRevealed(true)}
          className="hover:bg-muted focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-20 w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-(--control) duration-(--duration-fast) hover:border-(--accent-blue) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-[background-color,border-color]"
        >
          <span className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            Click to reveal team notes
          </span>
        </button>
      ) : notes.data ? (
        <TeamNotesEditor
          key={projectId}
          projectId={projectId}
          initialContent={notes.data.content}
        />
      ) : notes.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-danger text-sm">
            Couldn’t load team notes.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={notes.isFetching}
            onClick={() => void notes.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          Loading team notes…
        </p>
      )}
    </div>
  );
}

function TeamNotesEditor({
  projectId,
  initialContent,
}: {
  projectId: string;
  initialContent: string;
}) {
  const [content, setContent] = useState(initialContent);
  const [saveState, setSaveState] = useState<keyof typeof saveLabels>("idle");
  const pending = useRef<{ content: string } | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { mutateAsync } = trpc.projectNotes.upsert.useMutation();
  const { setData } = trpc.useUtils().projectNotes.get;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current) return inFlight.current;
    if (!pending.current) return;
    setSaveState("saving");

    const save = async () => {
      while (pending.current) {
        const edit = pending.current;
        const saved = await mutateAsync({ projectId, ...edit });
        setData({ projectId }, saved);
        if (pending.current === edit) pending.current = null;
      }
      setSaveState("saved");
    };

    inFlight.current = save()
      .catch((error: unknown) => {
        setSaveState("error");
        throw error;
      })
      .finally(() => {
        inFlight.current = null;
      });
    await inFlight.current;
  }, [mutateAsync, projectId, setData]);

  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  }, [flush]);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (!pending.current) return;

      const retryOnFailure = () => {
        void latestFlush.current().catch(() => {
          toast.error("Couldn’t save team notes.", {
            id: `team-notes-${projectId}`,
            duration: Infinity,
            action: { label: "Retry save", onClick: retryOnFailure },
          });
        });
      };
      // Keep the captured note available if an in-app exit interrupted its debounce.
      retryOnFailure();
    },
    [projectId],
  );

  const unsaved =
    saveState === "dirty" || saveState === "saving" || saveState === "error";
  useEffect(() => {
    if (!unsaved) return;
    function warnOnUnload(event: BeforeUnloadEvent) {
      if (!pending.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnOnUnload);
    return () => window.removeEventListener("beforeunload", warnOnUnload);
  }, [unsaved]);

  return (
    <>
      <textarea
        role="textbox"
        aria-label="Internal team notes"
        value={content}
        maxLength={50_000}
        placeholder="Add internal team notes…"
        onChange={(event) => {
          const content = event.target.value;
          setContent(content);
          pending.current = { content };
          if (!inFlight.current) setSaveState("dirty");
          clearTimeout(timer.current);
          timer.current = setTimeout(
            () => void flush().catch(() => undefined),
            500,
          );
        }}
        className="focus-visible:outline-ring placeholder:text-muted-foreground max-h-[200px] min-h-[80px] w-full resize-y rounded-lg border border-(--control) bg-(--pd-elevated) p-3 text-[13px] leading-normal text-(--pd-text-primary) outline-offset-2 focus-visible:outline-2"
      />
      {saveState !== "idle" && (
        <div className="flex items-center justify-between gap-2">
          <span
            role="status"
            className={
              saveState === "error"
                ? "text-danger text-xs"
                : saveState === "saved"
                  ? "text-success text-xs"
                  : "text-muted-foreground text-xs"
            }
          >
            {saveLabels[saveState]}
          </span>
          {unsaved && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saveState === "saving"}
              onClick={() => void flush().catch(() => undefined)}
            >
              {saveState === "error" ? "Retry save" : "Save notes"}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
