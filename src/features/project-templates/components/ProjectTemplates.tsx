"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { trpc, type RouterOutputs } from "@/trpc/client";
import { blueprintSchema, type WorkspaceView } from "../schemas";
import { TemplateEditor } from "./TemplateEditor";
import { InstantiateTemplate } from "./InstantiateTemplate";

type Template = RouterOutputs["projectTemplates"]["list"]["items"][number];
type DialogState =
  | { kind: "new" }
  | { kind: "edit" | "delete" | "instantiate"; template: Template };
const empty = { milestonesJson: [], foldersJson: [], checklistJson: [] };

function readBlueprint(template: Template) {
  const { milestonesJson, foldersJson, checklistJson } = template;
  return blueprintSchema.safeParse({
    milestonesJson,
    foldersJson,
    checklistJson,
  });
}

export function ProjectTemplates({
  canManage,
  view,
}: {
  canManage: boolean;
  view: WorkspaceView;
}) {
  const [dialog, setDialog] = useState<DialogState>();
  const utils = trpc.useUtils();
  const router = useRouter();
  const query = trpc.projectTemplates.list.useInfiniteQuery(
    { view },
    {
      getNextPageParam: (page) => page.nextCursor,
      staleTime: 0,
      refetchOnMount: true,
    },
  );
  const accessLost =
    query.error?.data?.code === "UNAUTHORIZED" ||
    query.error?.data?.code === "FORBIDDEN";
  const rows = accessLost
    ? []
    : (query.data?.pages.flatMap((page) => page.items) ?? []);
  const refreshTemplates = async (message: string) => {
    setDialog(undefined);
    await utils.projectTemplates.list.invalidate();
    toast.success(message);
  };
  const create = trpc.projectTemplates.create.useMutation({
    onSuccess: () => refreshTemplates("Template created."),
  });
  const update = trpc.projectTemplates.update.useMutation({
    onSuccess: () => refreshTemplates("Template updated."),
  });
  const remove = trpc.projectTemplates.remove.useMutation({
    onSuccess: () => refreshTemplates("Template deleted."),
  });
  const instantiate =
    trpc.projectTemplates.instantiateProjectFromTemplate.useMutation({
      onSuccess: ({ id }) => {
        void Promise.all([
          utils.project.getAll.invalidate(),
          utils.project.getBootstrap.invalidate(),
          utils.projects.list.invalidate(),
        ]);
        setDialog(undefined);
        toast.success("Project created.");
        router.push(`/projects/${id}`);
      },
    });
  const saving =
    create.isPending ||
    update.isPending ||
    remove.isPending ||
    instantiate.isPending;

  function open(next?: DialogState) {
    if (saving) return;
    create.reset();
    update.reset();
    remove.reset();
    instantiate.reset();
    setDialog(next);
  }

  const edited = dialog?.kind === "edit" ? dialog.template : undefined;
  const blueprint = edited ? readBlueprint(edited) : undefined;

  return (
    <section
      className="mx-auto max-w-5xl min-w-0 space-y-5 pointer-coarse:[&_a]:min-h-11 pointer-coarse:[&_button]:min-h-11"
      aria-labelledby="project-templates-title"
    >
      <Button asChild variant="ghost" size="sm" className="-ml-2 text-(--link)">
        <Link href="/projects">
          <ArrowLeft aria-hidden="true" />
          Projects
        </Link>
      </Button>
      <header className="flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            id="project-templates-title"
            className="text-2xl font-semibold tracking-tight"
          >
            Project templates
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Reuse milestones, folders, and onboarding steps when you start a
            project.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => open({ kind: "new" })}>
            <Plus aria-hidden="true" /> New template
          </Button>
        )}
      </header>
      {query.isPending && (
        <div
          role="status"
          className="bg-card divide-y rounded-(--radius-panel) border shadow-(--shadow-panel)"
        >
          <span className="sr-only">Loading templates</span>
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              aria-hidden
              className="flex min-h-24 flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="space-y-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-3 w-48 max-w-full" />
              </div>
              <Skeleton className="h-8 w-44" />
            </div>
          ))}
        </div>
      )}
      {query.isError && rows.length === 0 && (
        <div
          role="alert"
          className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-(--radius-panel) border p-5 text-sm shadow-(--shadow-panel)"
        >
          <p>Could not load project templates.</p>
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      )}
      {!query.isPending && !query.isError && rows.length === 0 && (
        <div className="bg-card space-y-1 rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)">
          <h2 className="text-base font-semibold">No project templates yet</h2>
          <p className="text-muted-foreground text-sm">
            {canManage
              ? "Create a template for a project you run often."
              : "Templates appear here when an owner or admin creates one."}
          </p>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="bg-card divide-y rounded-(--radius-panel) border shadow-(--shadow-panel)">
          {rows.map((template) => {
            const result = readBlueprint(template);
            const counts = result.data;
            return (
              <li
                key={template.id}
                className="flex min-w-0 flex-col gap-3 px-4 py-4 lg:flex-row lg:items-start lg:justify-between"
              >
                <div className="min-w-0 space-y-1 wrap-break-word">
                  <h2 className="text-base font-semibold">{template.name}</h2>
                  {template.description && (
                    <p className="text-muted-foreground text-sm whitespace-pre-line">
                      {template.description}
                    </p>
                  )}
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {counts
                      ? [
                          `${counts.milestonesJson.length} ${counts.milestonesJson.length === 1 ? "milestone" : "milestones"}`,
                          `${counts.foldersJson.length} ${counts.foldersJson.length === 1 ? "folder" : "folders"}`,
                          counts.checklistJson.length
                            ? `${counts.checklistJson.length} checklist ${counts.checklistJson.length === 1 ? "step" : "steps"}`
                            : "Default checklist",
                        ].join(" · ")
                      : "Template needs review"}
                  </p>
                </div>
                {canManage && (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!result.success}
                      onClick={() => open({ kind: "instantiate", template })}
                    >
                      Create project from template
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${template.name}`}
                      onClick={() => open({ kind: "edit", template })}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      aria-label={`Delete ${template.name}`}
                      onClick={() => open({ kind: "delete", template })}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {query.hasNextPage && (
        <Button
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage
            ? "Loading templates…"
            : query.isFetchNextPageError
              ? "Try again"
              : "Load more templates"}
        </Button>
      )}
      {rows.length > 0 &&
        query.isRefetchError &&
        !query.isFetchNextPageError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 text-sm"
          >
            <p>Could not refresh project templates.</p>
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          </div>
        )}

      <Dialog
        open={
          dialog?.kind === "new" ||
          dialog?.kind === "edit" ||
          dialog?.kind === "instantiate"
        }
        onOpenChange={(value) => {
          if (!value) open();
        }}
      >
        {dialog && dialog.kind !== "delete" && (
          <DialogPopup className="shadow-(--shadow-popover) sm:max-w-2xl pointer-coarse:[&_button]:min-h-11">
            <DialogHeader>
              <DialogTitle>
                {dialog.kind === "instantiate"
                  ? "Create project from template"
                  : edited
                    ? "Edit project template"
                    : "New project template"}
              </DialogTitle>
              <DialogDescription>
                {dialog.kind === "instantiate"
                  ? dialog.template.name
                  : "Choose the milestones, folders, and steps to include in new projects."}
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              {dialog.kind === "instantiate" ? (
                <InstantiateTemplate
                  template={dialog.template}
                  view={view}
                  saving={saving}
                  requestError={instantiate.error?.message}
                  onCreate={(input) =>
                    instantiate.mutateAsync({
                      ...input,
                      expectedOrgId: view.orgId,
                    })
                  }
                  onCancel={() => open()}
                />
              ) : (
                <>
                  {blueprint && !blueprint.success && (
                    <p className="text-destructive mb-3 text-sm" role="alert">
                      This template has invalid blueprint fields. Re-enter its
                      entries before saving.
                    </p>
                  )}
                  <TemplateEditor
                    initial={{
                      name: edited?.name ?? "",
                      description: edited?.description,
                      ...(blueprint?.data ?? empty),
                    }}
                    saving={saving}
                    requestError={
                      create.error?.message ?? update.error?.message
                    }
                    onSave={(input) => {
                      const fields = { ...input, expectedOrgId: view.orgId };
                      return edited
                        ? update.mutateAsync({ ...fields, id: edited.id })
                        : create.mutateAsync(fields);
                    }}
                    onCancel={() => open()}
                  />
                </>
              )}
            </DialogPanel>
          </DialogPopup>
        )}
      </Dialog>

      <AlertDialog
        open={dialog?.kind === "delete"}
        onOpenChange={(value) => {
          if (!value) open();
        }}
      >
        {dialog?.kind === "delete" && (
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Delete {dialog.template.name}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Projects already created from this template keep their
                milestones, folders, and checklist.
              </AlertDialogDescription>
              {remove.error && (
                <p role="alert" className="text-destructive text-sm">
                  {remove.error.message}
                </p>
              )}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose
                disabled={saving}
                render={<Button variant="outline" />}
              >
                Cancel
              </AlertDialogClose>
              <Button
                variant="destructive"
                disabled={saving}
                onClick={() => remove.mutate({ id: dialog.template.id })}
              >
                {saving ? "Deleting…" : "Delete template"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        )}
      </AlertDialog>
    </section>
  );
}
