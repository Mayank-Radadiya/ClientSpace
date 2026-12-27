"use client";

import { useRef, useState, type FormEvent } from "react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/trpc/client";
import { digestPeriod, type DigestPeriod } from "../schemas";

import styles from "./digests.module.css";

export function DigestGenerationForm({
  scope,
  period,
  openDigest,
}: {
  scope: string;
  period: DigestPeriod;
  openDigest: (digest: { id: string; status: "draft" | "sent" }) => void;
}) {
  const submitting = useRef(false);
  const [projectId, setProjectId] = useState("");
  const [search, setSearch] = useState("");
  const [start, setStart] = useState(period.periodStart);
  const [end, setEnd] = useState(period.periodEnd);
  const [invalidPeriod, setInvalidPeriod] = useState(false);
  const projects = trpc.statusDigests.targets.useQuery({ scope, search });
  const generate = trpc.statusDigests.generate.useMutation({
    onSuccess(result) {
      openDigest(result);
      if (result.method === "source")
        toast.success("Draft created from recorded project activity.");
      else if (result.method === "gemini") toast.success("Draft generated.");
      else toast.info("Opened the existing digest for this period.");
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = digestPeriod.safeParse({
      periodStart: start,
      periodEnd: end,
    });
    setInvalidPeriod(!parsed.success);
    if (!parsed.success || !projectId || submitting.current) return;
    submitting.current = true;
    try {
      await generate.mutateAsync({ scope, projectId, ...parsed.data });
    } catch {
      // The mutation error is rendered below the form.
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form
      onSubmit={submit}
      className={cn(styles.panel, "space-y-4 p-4 sm:p-5")}
    >
      <h2 className="text-base font-semibold">Generate a draft</h2>
      <div className="grid min-w-0 gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem_9rem_auto] xl:items-end">
        <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium">
          Find a project
          <Input
            className="min-h-9"
            value={search}
            maxLength={100}
            onChange={(event) => {
              setSearch(event.target.value);
              setProjectId("");
            }}
          />
        </label>
        <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium">
          Project
          <select
            className={cn(styles.select, "text-base sm:text-sm")}
            required
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
          >
            <option value="">
              {projects.isPending ? "Loading projects…" : "Choose a project"}
            </option>
            {projects.data?.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium">
          Period start
          <Input
            className="min-h-9 min-w-0 [&_input]:min-w-0"
            required
            type="date"
            value={start}
            max={end}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium">
          Period end
          <Input
            className="min-h-9 min-w-0 [&_input]:min-w-0"
            required
            type="date"
            value={end}
            min={start}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <Button
          type="submit"
          className="justify-self-start"
          disabled={!projectId || generate.isPending}
        >
          {generate.isPending ? "Generating…" : "Generate draft"}
        </Button>
      </div>
      {projects.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-destructive text-sm">
            Could not load projects.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void projects.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {projects.isSuccess && !projects.data.length && (
        <p role="status" className="text-muted-foreground text-sm">
          {search
            ? "No projects match your search."
            : "Add a project with an active client to generate a digest."}
        </p>
      )}
      {invalidPeriod && (
        <p role="alert" className="text-destructive text-sm">
          Choose a period of one to seven days.
        </p>
      )}
      {generate.isError && (
        <p role="alert" className="text-destructive text-sm">
          {generate.error.message}
        </p>
      )}
    </form>
  );
}
