"use client";

import { type FormEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDebounce } from "@/lib/hooks/useDebounce";
import { trpc } from "@/lib/trpc/client";
import { maxLibraryHtmlLength, variableKeys } from "../lib/variables";
import { Retry, TemplatePreview } from "./TemplatePreview";

export type LibraryFields = { title: string; detail: string; bodyHtml: string };

export function LibraryEditor({
  kind,
  initial,
  saving,
  onSave,
  onCancel,
}: {
  kind: "template" | "clause";
  initial?: LibraryFields;
  saving: boolean;
  onSave: (fields: LibraryFields) => Promise<void>;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState(
    initial ?? { title: "", detail: "", bodyHtml: "" },
  );
  const [error, setError] = useState("");
  const id = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const isTemplate = kind === "template";

  function insert(source: string) {
    const body = bodyRef.current;
    if (!body) return;
    const start = body.selectionStart;
    const end = body.selectionEnd;
    const bodyHtml =
      fields.bodyHtml.slice(0, start) + source + fields.bodyHtml.slice(end);
    if (bodyHtml.length > maxLibraryHtmlLength) {
      setError("Shorten the body before inserting more text.");
      return;
    }
    setFields({ ...fields, bodyHtml });
    setError("");
    requestAnimationFrame(() => {
      body.focus();
      body.setSelectionRange(start + source.length, start + source.length);
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    try {
      await onSave(fields);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Couldn’t save. Try again.",
      );
    }
  }

  return (
    <div className="bg-card min-w-0 rounded-lg border">
      <form
        className="grid gap-4 p-4 sm:p-5"
        onSubmit={(event) => void save(event)}
      >
        <h2 className="text-foreground text-xl font-semibold">
          {initial ? "Edit" : "New"} {kind}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-title`} className="text-sm font-medium">
              {isTemplate ? "Name" : "Title"}
            </label>
            <Input
              id={`${id}-title`}
              required
              maxLength={255}
              value={fields.title}
              onChange={(event) =>
                setFields({ ...fields, title: event.target.value })
              }
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-detail`} className="text-sm font-medium">
              {isTemplate ? "Description (optional)" : "Category"}
            </label>
            <Input
              id={`${id}-detail`}
              required={!isTemplate}
              maxLength={isTemplate ? 1000 : 255}
              value={fields.detail}
              onChange={(event) =>
                setFields({ ...fields, detail: event.target.value })
              }
            />
          </div>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-body`} className="text-sm font-medium">
            Body (HTML)
          </label>
          <Textarea
            id={`${id}-body`}
            ref={bodyRef}
            required
            rows={8}
            maxLength={maxLibraryHtmlLength}
            value={fields.bodyHtml}
            className="min-h-40 font-mono text-sm"
            onChange={(event) =>
              setFields({ ...fields, bodyHtml: event.target.value })
            }
          />
        </div>
        {isTemplate && (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Insert variable</p>
              <div className="flex flex-wrap gap-1.5">
                {variableKeys.map((key) => (
                  <Button
                    key={key}
                    type="button"
                    variant="outline"
                    size="xs"
                    className="font-mono"
                    onClick={() => insert(`{{${key}}}`)}
                  >
                    {key}
                  </Button>
                ))}
              </div>
            </div>
            <InsertClause insert={insert} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={saving}>
            {saving ? "Saving…" : `Save ${kind}`}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </Button>
        </div>
      </form>
      {isTemplate && (
        <div className="border-t">
          <TemplatePreview bodyHtml={fields.bodyHtml} />
        </div>
      )}
    </div>
  );
}

function InsertClause({ insert }: { insert: (source: string) => void }) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const [inserting, setInserting] = useState(false);
  const clauses = trpc.contractTemplates.listClauses.useQuery({
    search: useDebounce(search, 250),
  });
  const utils = trpc.useUtils();

  async function addClause() {
    setInserting(true);
    setError(false);
    try {
      const clause = await utils.contractTemplates.getClause.fetch(
        { id: selected },
        { staleTime: 0 },
      );
      insert(`\n${clause.bodyHtml}\n`);
    } catch {
      setError(true);
    } finally {
      setInserting(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Reusable clause
      </label>
      <div className="flex min-w-0 flex-wrap gap-2">
        <select
          id={id}
          className="bg-background focus-visible:ring-ring h-9 min-w-0 flex-1 rounded-md border px-2 text-sm focus-visible:ring-2"
          value={selected}
          disabled={clauses.isPending || clauses.isError || inserting}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">
            {clauses.isPending
              ? "Loading clauses…"
              : !clauses.data?.items.length
                ? "No clauses available"
                : "Choose a clause"}
          </option>
          {clauses.data?.items.map((clause) => (
            <option key={clause.id} value={clause.id}>
              {clause.category} · {clause.title}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          disabled={!selected || inserting}
          onClick={() => void addClause()}
        >
          {inserting ? "Inserting…" : "Insert clause"}
        </Button>
      </div>
      {(clauses.data?.nextOffset != null || search) && (
        <Input
          type="search"
          aria-label="Search reusable clauses"
          value={search}
          maxLength={100}
          onChange={(event) => {
            setSearch(event.target.value);
            setSelected("");
          }}
          placeholder="Find a clause"
        />
      )}
      {clauses.isError && (
        <Retry
          label="Couldn’t load reusable clauses."
          retry={() => void clauses.refetch()}
          pending={clauses.isFetching}
        />
      )}
      {error && (
        <Retry
          label="Couldn’t insert the clause."
          retry={() => void addClause()}
          pending={inserting || !selected}
        />
      )}
    </div>
  );
}
