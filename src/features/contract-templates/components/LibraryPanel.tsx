"use client";

import { useId, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { trpc } from "@/trpc/client";
import { useDebounce } from "@/lib/hooks/useDebounce";
import { cn } from "@/lib/utils";
import { LibraryEditor, type LibraryFields } from "./LibraryEditor";
import { ContractBody, Retry, TemplatePreview } from "./TemplatePreview";

type Kind = "template" | "clause";
type Mode = "view" | "edit" | "create";

export function LibraryPanel({ kind }: { kind: Kind }) {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<{ id: string; mode: Mode } | null>(
    null,
  );
  const searchId = useId();
  const input = { search: useDebounce(search, 250), offset };
  const templateList = trpc.contractTemplates.listTemplates.useQuery(input, {
    enabled: kind === "template",
  });
  const clauseList = trpc.contractTemplates.listClauses.useQuery(input, {
    enabled: kind === "clause",
  });
  const list = kind === "template" ? templateList : clauseList;
  const items = (list.data?.items ?? []).map((row) => ({
    id: row.id,
    title: "name" in row ? row.name : row.title,
    detail: "description" in row ? row.description : row.category,
  }));
  const id = selection?.id ?? items[0]?.id ?? "";
  const mode = selection?.mode ?? "view";
  const canManage = list.data?.canManage ?? false;
  const isTemplate = kind === "template";
  const label = isTemplate ? "templates" : "clauses";

  const template = trpc.contractTemplates.getTemplate.useQuery(
    { id },
    { enabled: !!id && isTemplate && mode !== "create" },
  );
  const clause = trpc.contractTemplates.getClause.useQuery(
    { id },
    { enabled: !!id && !isTemplate && mode !== "create" },
  );
  const record = isTemplate ? template : clause;
  const fields: LibraryFields = record.data
    ? {
        title: "name" in record.data ? record.data.name : record.data.title,
        detail:
          ("description" in record.data
            ? record.data.description
            : record.data.category) ?? "",
        bodyHtml: record.data.bodyHtml,
      }
    : { title: "", detail: "", bodyHtml: "" };

  const utils = trpc.useUtils();
  const createTemplate = trpc.contractTemplates.createTemplate.useMutation();
  const updateTemplate = trpc.contractTemplates.updateTemplate.useMutation();
  const deleteTemplate = trpc.contractTemplates.deleteTemplate.useMutation();
  const createClause = trpc.contractTemplates.createClause.useMutation();
  const updateClause = trpc.contractTemplates.updateClause.useMutation();
  const deleteClause = trpc.contractTemplates.deleteClause.useMutation();
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function save(values: LibraryFields, bodyChanged: boolean) {
    setIsSaving(true);
    try {
      let saved;
      if (isTemplate) {
        const data = {
          name: values.title,
          description: values.detail,
          bodyHtml: values.bodyHtml,
        };
        saved =
          mode === "create"
            ? await createTemplate.mutateAsync(data)
            : await updateTemplate.mutateAsync({
                id,
                ...data,
                bodyHtml: bodyChanged ? data.bodyHtml : undefined,
              });
        await Promise.all([
          utils.contractTemplates.listTemplates.invalidate(),
          utils.contractTemplates.getTemplate.invalidate({ id: saved.id }),
          utils.contractTemplates.preview.invalidate(),
        ]);
      } else {
        const data = {
          title: values.title,
          category: values.detail,
          bodyHtml: values.bodyHtml,
        };
        saved =
          mode === "create"
            ? await createClause.mutateAsync(data)
            : await updateClause.mutateAsync({
                id,
                ...data,
                bodyHtml: bodyChanged ? data.bodyHtml : undefined,
              });
        await Promise.all([
          utils.contractTemplates.listClauses.invalidate(),
          utils.contractTemplates.getClause.invalidate({ id: saved.id }),
        ]);
      }
      setSelection({ id: saved.id, mode: "view" });
      toast.success(isTemplate ? "Template saved" : "Clause saved");
    } finally {
      setIsSaving(false);
    }
  }

  async function remove() {
    setDeleteError("");
    setIsDeleting(true);
    try {
      if (isTemplate) {
        await deleteTemplate.mutateAsync({ id });
        setSelection(null);
        await utils.contractTemplates.listTemplates.invalidate();
      } else {
        await deleteClause.mutateAsync({ id });
        setSelection(null);
        await utils.contractTemplates.listClauses.invalidate();
      }
      setDeleteOpen(false);
      toast.success(isTemplate ? "Template deleted" : "Clause deleted");
    } catch {
      setDeleteError("Deletion failed. Try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  function openNew() {
    setSelection({ id: "", mode: "create" });
  }

  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(220px,288px)_minmax(0,1fr)]">
      <section
        aria-label={isTemplate ? "Template library" : "Reusable clauses"}
        className="bg-card min-w-0 overflow-hidden rounded-xl border shadow-(--shadow-panel)"
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b p-3">
          <label className="sr-only" htmlFor={searchId}>
            Search {label}
          </label>
          <Input
            id={searchId}
            type="search"
            placeholder="Search"
            value={search}
            maxLength={100}
            className="min-w-28 flex-1 pointer-coarse:min-h-11"
            onChange={(event) => {
              setSearch(event.target.value);
              setOffset(0);
            }}
          />
          {canManage && (
            <Button size="sm" variant="outline" onClick={openNew}>
              <Plus aria-hidden="true" />{" "}
              {isTemplate ? "New template" : "New clause"}
            </Button>
          )}
        </div>
        {list.isPending ? (
          <div
            aria-label={`Loading ${label}`}
            role="status"
            className="grid gap-3 p-3"
          >
            {[1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-11" />
            ))}
          </div>
        ) : list.isError ? (
          <Retry
            label={`Couldn’t load ${label}.`}
            retry={() => void list.refetch()}
            pending={list.isFetching}
          />
        ) : items.length ? (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={
                    id === item.id && mode !== "create" ? "true" : undefined
                  }
                  className={cn(
                    "text-foreground focus-visible:outline-ring flex min-h-11 w-full min-w-0 items-center justify-between gap-2 border-s-2 py-3 ps-2.5 pe-3 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2",
                    id === item.id && mode !== "create"
                      ? "bg-accent-blue-soft border-s-accent-blue"
                      : "hover:bg-muted border-transparent",
                  )}
                  onClick={() => setSelection({ id: item.id, mode: "view" })}
                >
                  <span className="min-w-0">
                    <span className="block font-medium wrap-anywhere">
                      {item.title}
                    </span>
                    {item.detail && (
                      <span className="text-muted-foreground block truncate text-xs">
                        {item.detail}
                      </span>
                    )}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0"
                  />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-muted-foreground p-4 text-sm">
            {input.search ? `No matching ${label}.` : `No ${label} yet.`}
          </div>
        )}
        {(offset > 0 || list.data?.nextOffset != null) && (
          <div className="flex justify-between gap-2 border-t p-3">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 30))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={list.data?.nextOffset == null}
              onClick={() => setOffset(list.data?.nextOffset ?? offset)}
            >
              Next
            </Button>
          </div>
        )}
      </section>

      {mode === "create" && canManage ? (
        <LibraryEditor
          key={`new-${kind}`}
          kind={kind}
          saving={isSaving}
          onSave={save}
          onCancel={() => setSelection(null)}
        />
      ) : (
        id &&
        (record.isPending ? (
          <div
            role="status"
            aria-label={`Loading ${kind}`}
            className="bg-card grid gap-4 rounded-xl border p-4 shadow-(--shadow-panel)"
          >
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-36" />
          </div>
        ) : record.isError ? (
          <div className="bg-card rounded-xl border shadow-(--shadow-panel)">
            <Retry
              label={`Couldn’t load the ${kind}.`}
              retry={() => void record.refetch()}
              pending={record.isFetching}
            />
          </div>
        ) : mode === "edit" && canManage ? (
          <LibraryEditor
            key={id}
            kind={kind}
            initial={fields}
            storedTemplateId={isTemplate ? id : undefined}
            saving={isSaving}
            onSave={save}
            onCancel={() => setSelection({ id, mode: "view" })}
          />
        ) : (
          <section
            aria-label={fields.title}
            className="bg-card min-w-0 rounded-xl border shadow-(--shadow-panel)"
          >
            <header className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
              <div className="min-w-0 flex-1">
                <h2 className="text-foreground text-xl font-semibold wrap-anywhere">
                  {fields.title}
                </h2>
                {fields.detail && (
                  <p className="text-muted-foreground mt-1 text-sm wrap-anywhere whitespace-pre-line">
                    {fields.detail}
                  </p>
                )}
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelection({ id, mode: "edit" })}
                  >
                    Edit
                  </Button>
                  <AlertDialog
                    open={deleteOpen}
                    onOpenChange={(open) => {
                      if (isDeleting) return;
                      setDeleteError("");
                      setDeleteOpen(open);
                    }}
                  >
                    <AlertDialogTrigger
                      render={<Button variant="ghost" size="sm" />}
                    >
                      Delete
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete {kind}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Remove “{fields.title}” from the library.
                        </AlertDialogDescription>
                        {deleteError && (
                          <p role="alert" className="text-destructive text-sm">
                            {deleteError}
                          </p>
                        )}
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogClose
                          render={
                            <Button variant="outline" disabled={isDeleting} />
                          }
                        >
                          Cancel
                        </AlertDialogClose>
                        <Button
                          variant="destructive"
                          disabled={isDeleting}
                          onClick={() => void remove()}
                        >
                          {isDeleting ? "Deleting…" : "Delete"}
                        </Button>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              )}
            </header>
            {isTemplate ? (
              <TemplatePreview key={id} templateId={id} canCreate={canManage} />
            ) : (
              <ContractBody source={fields.bodyHtml} />
            )}
          </section>
        ))
      )}
    </div>
  );
}
