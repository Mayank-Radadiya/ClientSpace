"use client";

import { type FormEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDebounce } from "@/lib/hooks/useDebounce";
import { trpc } from "@/trpc/client";
import {
  libraryHtmlLengthMessage,
  maxLibraryHtmlLength,
  variableKeys,
} from "../lib/variables";
import { Retry, TemplatePreview } from "./TemplatePreview";

export type LibraryFields = { title: string; detail: string; bodyHtml: string };

export function LibraryEditor({
  kind,
  initial,
  storedTemplateId,
  saving,
  onSave,
  onCancel,
}: {
  kind: "template" | "clause";
  initial?: LibraryFields;
  storedTemplateId?: string;
  saving: boolean;
  onSave: (fields: LibraryFields, bodyChanged: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState(
    initial ?? { title: "", detail: "", bodyHtml: "" },
  );
  const [originalBody] = useState(initial?.bodyHtml);
  const latestFields = useRef(fields);
  const [insertingClause, setInsertingClause] = useState(false);
  const clauseInsertionPending = useRef(false);
  const [error, setError] = useState("");
  const id = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const isTemplate = kind === "template";
  const bodyChanged = fields.bodyHtml !== originalBody;
  const overBodyLimit = fields.bodyHtml.length > maxLibraryHtmlLength;

  function updateFields(changes: Partial<LibraryFields>) {
    latestFields.current = { ...latestFields.current, ...changes };
    setFields(latestFields.current);
  }

  async function insert(source: string | (() => Promise<string>)) {
    const body = bodyRef.current;
    if (!body) return;
    const focused = document.activeElement;
    const original = latestFields.current.bodyHtml;
    const { selectionStart, selectionEnd } = body;
    const text = typeof source === "string" ? source : await source();
    if (bodyRef.current !== body) return;
    const current = latestFields.current.bodyHtml;
    // A changed document invalidates the saved range. Append to keep all edits.
    const start = current === original ? selectionStart : current.length;
    const end = current === original ? selectionEnd : current.length;
    const next = current.slice(0, start) + text + current.slice(end);
    if (next.length > maxLibraryHtmlLength) {
      setError("Shorten the body before inserting more text.");
      return;
    }
    updateFields({ bodyHtml: next });
    setError("");
    requestAnimationFrame(() => {
      if (bodyRef.current !== body || body.value !== next) return;
      if (
        document.activeElement === focused ||
        document.activeElement === document.body
      ) {
        body.focus();
      }
      body.setSelectionRange(start + text.length, start + text.length);
    });
  }

  async function insertClause(source: () => Promise<string>) {
    if (saving || clauseInsertionPending.current) return;
    // Guard events that arrive before React renders the disabled controls.
    clauseInsertionPending.current = true;
    setInsertingClause(true);
    try {
      await insert(source);
    } finally {
      clauseInsertionPending.current = false;
      setInsertingClause(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || insertingClause || clauseInsertionPending.current) return;
    if (bodyChanged && overBodyLimit) {
      setError(libraryHtmlLengthMessage);
      return;
    }
    setError("");
    try {
      await onSave(fields, bodyChanged);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Couldn’t save. Try again.",
      );
    }
  }

  return (
    <div className="bg-card min-w-0 rounded-xl border shadow-(--shadow-panel)">
      <form
        className="grid gap-4 p-4 sm:p-5 pointer-coarse:[&_input]:min-h-11"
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
              onChange={(event) => updateFields({ title: event.target.value })}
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
              onChange={(event) => updateFields({ detail: event.target.value })}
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
            onChange={(event) => updateFields({ bodyHtml: event.target.value })}
          />
          {overBodyLimit && (
            <p className="text-muted-foreground text-sm">
              Shorten the body to 32,000 characters before saving body changes.
            </p>
          )}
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
                    className="bg-accent-blue-soft text-link border-accent-blue/50 font-mono text-xs pointer-coarse:min-h-11"
                    onClick={() => void insert(`{{${key}}}`)}
                  >
                    {key}
                  </Button>
                ))}
              </div>
            </div>
            <InsertClause insert={insertClause} inserting={insertingClause} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={saving || insertingClause}>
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
          {storedTemplateId && overBodyLimit && !bodyChanged ? (
            <TemplatePreview templateId={storedTemplateId} canCreate={false} />
          ) : (
            <TemplatePreview bodyHtml={fields.bodyHtml} />
          )}
        </div>
      )}
    </div>
  );
}

function InsertClause({
  insert,
  inserting,
}: {
  insert: (source: () => Promise<string>) => Promise<void>;
  inserting: boolean;
}) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const clauses = trpc.contractTemplates.listClauses.useQuery({
    search: useDebounce(search, 250),
  });
  const utils = trpc.useUtils();

  async function addClause() {
    setError(false);
    try {
      await insert(async () => {
        const clause = await utils.contractTemplates.getClause.fetch(
          { id: selected },
          { staleTime: 0 },
        );
        return `\n${clause.bodyHtml}\n`;
      });
    } catch {
      setError(true);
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
          className="bg-background border-control enabled:hover:border-accent-blue focus-visible:outline-ring min-h-9 min-w-0 flex-1 rounded-md border px-2.5 text-sm shadow-(--shadow-control) focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 pointer-coarse:min-h-11"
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
