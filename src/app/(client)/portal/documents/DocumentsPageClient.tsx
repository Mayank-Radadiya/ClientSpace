"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Browse your project files by file type.
        </p>
      </div>

      {projects === null ? (
        <div className="bg-card space-y-3 rounded-xl border p-6 text-sm">
          <p role="alert">Documents couldn’t load. Try again.</p>
          <Button
            variant="outline"
            onClick={() => startRetry(() => router.refresh())}
            disabled={retrying}
          >
            {retrying ? "Retrying…" : "Try again"}
          </Button>
        </div>
      ) : !hasDocuments ? (
        <div className="bg-card space-y-3 rounded-xl border p-6 text-sm">
          <p className="text-muted-foreground">
            {projects.length === 0
              ? "Documents will appear here when you have a project."
              : "There are no files in your projects yet."}
          </p>
          <Link
            href="/portal/projects"
            className="text-primary font-medium underline"
          >
            View projects
          </Link>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            />
            <Input
              type="search"
              aria-label="Search by project or file type"
              placeholder="Search by project or file type"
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
                  className="bg-card min-w-0 rounded-xl border p-4"
                >
                  <h2 className="text-base font-semibold break-words">
                    {project.name}
                  </h2>
                  <ul className="divide-border mt-2 divide-y text-sm">
                    {project.categories.map(({ kind, count }) => (
                      <li
                        key={kind}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <span>{kind}</span>
                        <span className="text-muted-foreground shrink-0 tabular-nums">
                          {count} {count === 1 ? "file" : "files"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={`/portal/projects/${project.id}/files`}
                    className="text-primary mt-3 inline-block text-sm font-medium underline"
                  >
                    View project files
                  </Link>
                </section>
              ))}
            </div>
          ) : (
            <div className="bg-card space-y-3 rounded-xl border p-6 text-sm">
              <p role="status">No documents match your search.</p>
              <Button variant="outline" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
