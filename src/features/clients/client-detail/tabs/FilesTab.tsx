"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc/client";
import { ClientQueryError } from "../../components/ClientQueryError";

type ClientProject = { id: string; name: string };

export function FilesTab({ projects }: { projects: readonly ClientProject[] }) {
  return (
    <section aria-labelledby="client-files-heading" className="space-y-3">
      <h2
        id="client-files-heading"
        className="text-foreground text-base font-semibold"
      >
        Project files
      </h2>
      {projects.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Files appear here once this client has a project.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Recent top-level files are shown for each project. Open a project’s
            files to browse folders and manage uploads.
          </p>
          <ul className="space-y-3">
            {projects.map((project) => (
              <ProjectFiles key={project.id} project={project} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ProjectFiles({ project }: { project: ClientProject }) {
  const files = trpc.file.getAssets.useQuery({
    projectId: project.id,
    limit: 5,
  });

  return (
    <li className="border-border bg-card space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-foreground min-w-0 text-sm font-semibold break-words">
          {project.name}
        </h3>
        <Link
          href={`/projects/${project.id}/files`}
          aria-label={`Open files for ${project.name}`}
          className="text-primary text-sm underline-offset-4 hover:underline focus-visible:underline"
        >
          Open project files
        </Link>
      </div>
      {files.isError ? (
        <ClientQueryError
          message="Could not load this project’s files."
          retry={() => void files.refetch()}
          retrying={files.isFetching}
        />
      ) : files.isPending ? (
        <p className="text-muted-foreground text-sm" role="status">
          Loading files…
        </p>
      ) : files.data.length === 0 ? (
        <p className="text-muted-foreground text-sm">No top-level files yet.</p>
      ) : (
        <ul className="divide-border divide-y">
          {files.data.map((file) => (
            <li
              key={file.id}
              className="text-foreground py-2 text-sm break-words"
            >
              {file.name}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
