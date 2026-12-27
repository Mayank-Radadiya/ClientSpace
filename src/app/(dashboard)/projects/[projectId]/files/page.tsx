import { Suspense } from "react";
import { TRPCError } from "@trpc/server";
import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { getServerCaller } from "@/trpc/server";

// Components
import { FilesSidebarSkeleton } from "@/features/files/components/FilesSidebarSkeleton";
import { FilesContentSkeleton } from "@/features/files/components/FilesContentSkeleton";
import { FilesPageClient } from "@/features/files/components/FilesPageClient";

// UI (shadcn/ui)
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

type FilesPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function FilesPage({ params }: FilesPageProps) {
  const { projectId } = await params;

  // 1. Strict null check for caller if your setup allows it to be null
  const caller = await getServerCaller();
  if (!caller) notFound();

  const [project, initialFiles] = await Promise.all([
    caller.project.getById({ id: projectId }).catch((error: unknown) => {
      if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
      throw error;
    }),
    caller.file.list({ projectId }),
  ]);
  // const project = await caller.project
  //   .getById({ id: projectId })
  //   .catch(() => null);
  if (!project) notFound();

  return (
    <NuqsAdapter>
      <div className="bg-background flex h-full w-full flex-col overflow-hidden">
        {/* ── Page Header ─────────────────────────────────────────────── */}
        <header className="bg-background flex min-w-0 shrink-0 flex-col gap-3 border-b px-4 py-3 sm:px-6">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink
                  href="/projects"
                  className="text-(--link) underline-offset-4 hover:underline"
                >
                  Projects
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink
                  href={`/projects/${projectId}`}
                  className="block max-w-[min(42vw,15rem)] truncate text-(--link) underline-offset-4 hover:underline"
                >
                  {project.name}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>Files</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-foreground text-2xl font-semibold tracking-tight">
                Files
              </h1>
              {project.client?.companyName && (
                <div className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <Building2 className="h-4 w-4 shrink-0 opacity-70" />
                  <span className="font-sans">
                    {project.client.companyName}
                  </span>
                </div>
              )}
            </div>
            {/* Future-proofing: Empty slot for page-level actions (e.g., "Upload") */}
          </div>
        </header>

        {/* ── Split Layout: Sidebar + Content ─────────────────────────── */}
        <main className="bg-background flex min-h-0 flex-1 overflow-hidden">
          <Suspense
            fallback={
              <div className="flex h-full w-full min-w-0 flex-col lg:flex-row">
                <FilesSidebarSkeleton />
                <FilesContentSkeleton />
              </div>
            }
          >
            <FilesPageClient
              projectId={projectId}
              initialFiles={initialFiles}
            />
          </Suspense>
        </main>
      </div>
    </NuqsAdapter>
  );
}
