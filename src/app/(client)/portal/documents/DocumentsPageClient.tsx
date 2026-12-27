"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FileText, FolderOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ProjectDocuments = {
  id: string;
  name: string;
  categories: { kind: string; count: number }[];
};

export function DocumentsPageClient({
  projects,
}: {
  projects: ProjectDocuments[] | null;
}) {
  const [search, setSearch] = useState("");
  const [retrying, startRetry] = useTransition();
  const router = useRouter();
  const query = search.trim().toLowerCase();
  const hasDocuments = projects?.some((project) => project.categories.length);
  const matches = projects
    ?.map((project) => ({
      ...project,
      categories: project.name.toLowerCase().includes(query)
        ? project.categories
        : project.categories.filter(({ kind }) =>
            kind.toLowerCase().includes(query),
          ),
    }))
    .filter((project) => project.categories.length);

  return (
    <div className="space-y-6">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Documents
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Browse your project deliverables grouped by file type.
        </p>
      </header>

      {projects === null ? (
        <div className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-xl border p-6 text-sm">
          <p role="alert" className="text-foreground font-medium">
            Documents couldn’t load. Try again.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => startRetry(() => router.refresh())}
            disabled={retrying}
          >
            {retrying ? "Retrying…" : "Try again"}
          </Button>
        </div>
      ) : !hasDocuments ? (
        <div className="bg-card border-border flex flex-col items-start gap-3 rounded-xl border p-6 text-sm shadow-(--shadow-panel)">
          <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-lg">
            <FolderOpen className="size-5" aria-hidden="true" />
          </span>
          <p className="text-muted-foreground">
            {projects.length === 0
              ? "Documents will appear here when you have a project."
              : "There are no files in your projects yet."}
          </p>
          <Link
            href="/portal/projects"
            className="portal-accent-text inline-flex items-center gap-1 font-medium"
          >
            View projects
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          <div className="relative max-w-md">
            <Search
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
            />
            <Input
              type="search"
              aria-label="Search by project or file type"
              placeholder="Search by project or file type…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>

          {matches?.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {matches.map((project) => (
                <section
                  key={project.id}
                  className="bg-card border-border flex min-w-0 flex-col justify-between rounded-xl border p-5 shadow-(--shadow-panel)"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
                        <FileText className="size-4" aria-hidden="true" />
                      </span>
                      <h2 className="text-foreground min-w-0 flex-1 text-base font-semibold wrap-anywhere">
                        {project.name}
                      </h2>
                    </div>

                    <ul className="divide-border mt-3 divide-y text-sm">
                      {project.categories.map(({ kind, count }) => (
                        <li
                          key={kind}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <span className="text-foreground">{kind}</span>
                          <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums">
                            {count} {count === 1 ? "file" : "files"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-border mt-4 border-t pt-3.5">
                    <Link
                      href={`/portal/projects/${project.id}/files`}
                      className="portal-accent-text inline-flex items-center gap-1 text-sm font-medium"
                    >
                      View project files
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="bg-card border-border space-y-3 rounded-xl border p-6 text-sm shadow-(--shadow-panel)">
              <p role="status" className="text-muted-foreground">
                No documents match your search.
              </p>
              <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
