"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  blueprintLimit,
  templateInput,
  type Blueprint,
  type TemplateInput,
} from "../schemas";

type Draft = Blueprint & { name: string; description?: string | null };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

function Entries<T>({
  label,
  rows,
  empty,
  add,
  onChange,
  render,
}: {
  label: string;
  rows: T[];
  empty: string;
  add: () => T;
  onChange: (rows: T[]) => void;
  render: (row: T, update: (row: T) => void) => ReactNode;
}) {
  const [keys, setKeys] = useState(() => rows.map((_, index) => index));
  const [nextKey, setNextKey] = useState(rows.length);
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-lg border p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      {rows.length === 0 && (
        <p className="text-muted-foreground text-sm">{empty}</p>
      )}
      {rows.map((row, index) => (
        <div
          key={keys[index]}
          className="bg-muted/45 grid min-w-0 gap-2 rounded-md p-3"
        >
          {render(row, (updated) =>
            onChange(rows.map((entry, i) => (i === index ? updated : entry))),
          )}
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className="justify-self-start"
            aria-label={`Remove ${label.toLowerCase()} entry ${index + 1}`}
            onClick={() => {
              setKeys(keys.filter((_, i) => i !== index));
              onChange(rows.filter((_, i) => i !== index));
            }}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        type="button"
        className="justify-self-start"
        disabled={rows.length >= blueprintLimit}
        onClick={() => {
          setKeys([...keys, nextKey]);
          setNextKey(nextKey + 1);
          onChange([...rows, add()]);
        }}
      >
        <Plus aria-hidden="true" /> Add{" "}
        {label === "Checklist"
          ? "step"
          : label === "Folders"
            ? "folder"
            : "milestone"}
      </Button>
    </fieldset>
  );
}

export function TemplateEditor({
  initial,
  saving,
  requestError,
  onSave,
  onCancel,
}: {
  initial: Draft;
  saving: boolean;
  requestError?: string;
  onSave: (input: TemplateInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const dispatching = useRef(false);
  const [invalid, setInvalid] = useState<string>();
  function patch(fields: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...fields }));
    setInvalid(undefined);
  }

  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving || dispatching.current) return;
        const parsed = templateInput.safeParse(draft);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          if (issue) {
            const [field, index] = issue.path;
            const label =
              field === "milestonesJson"
                ? "Milestones"
                : field === "foldersJson"
                  ? "Folders"
                  : field === "checklistJson"
                    ? "Checklist"
                    : "Template";
            setInvalid(
              `${label}${typeof index === "number" ? ` entry ${index + 1}` : ""} — ${issue.message}`,
            );
          }
          return;
        }
        setInvalid(undefined);
        dispatching.current = true;
        try {
          await onSave(parsed.data);
        } catch {
          // The mutation renders the error next to the form controls.
        } finally {
          dispatching.current = false;
        }
      }}
    >
      <Field label="Template name">
        <Input
          value={draft.name}
          required
          maxLength={120}
          onChange={(event) => patch({ name: event.target.value })}
        />
      </Field>
      <Field label="Description">
        <Textarea
          value={draft.description ?? ""}
          maxLength={2000}
          rows={2}
          onChange={(event) => patch({ description: event.target.value })}
        />
      </Field>
      <Entries<Blueprint["milestonesJson"][number]>
        label="Milestones"
        rows={draft.milestonesJson}
        empty="No milestones added."
        add={() => ({ title: "" })}
        onChange={(milestonesJson) => patch({ milestonesJson })}
        render={(row, update) => (
          <>
            <Field label="Milestone title">
              <Input
                required
                maxLength={120}
                value={row.title}
                onChange={(event) =>
                  update({ ...row, title: event.target.value })
                }
              />
            </Field>
            <Field label="Milestone description">
              <Textarea
                rows={2}
                maxLength={2000}
                value={row.description ?? ""}
                onChange={(event) =>
                  update({ ...row, description: event.target.value })
                }
              />
            </Field>
          </>
        )}
      />
      <Entries
        label="Folders"
        rows={draft.foldersJson}
        empty="No folders added."
        add={() => ""}
        onChange={(foldersJson) => patch({ foldersJson })}
        render={(row, update) => (
          <Field label="Folder name">
            <Input
              required
              maxLength={100}
              value={row}
              onChange={(event) => update(event.target.value)}
            />
          </Field>
        )}
      />
      <Entries<Blueprint["checklistJson"][number]>
        label="Checklist"
        rows={draft.checklistJson}
        empty="New projects use the default brief, assets, contract and deposit steps."
        add={() => ({ itemKey: "", title: "", required: true })}
        onChange={(checklistJson) => patch({ checklistJson })}
        render={(row, update) => (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Step title">
                <Input
                  required
                  maxLength={120}
                  value={row.title}
                  onChange={(event) =>
                    update({ ...row, title: event.target.value })
                  }
                />
              </Field>
              <Field label="Step key">
                <Input
                  required
                  maxLength={64}
                  placeholder="project-brief"
                  value={row.itemKey}
                  onChange={(event) =>
                    update({ ...row, itemKey: event.target.value })
                  }
                />
              </Field>
            </div>
            <Field label="Instructions">
              <Textarea
                rows={2}
                maxLength={2000}
                value={row.description ?? ""}
                onChange={(event) =>
                  update({ ...row, description: event.target.value })
                }
              />
            </Field>
            <Field label="Portal link">
              <Input
                maxLength={300}
                placeholder="/portal/documents"
                value={row.actionUrl ?? ""}
                onChange={(event) =>
                  update({ ...row, actionUrl: event.target.value || null })
                }
              />
            </Field>
            <label className="flex w-fit items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary"
                checked={row.required}
                onChange={(event) =>
                  update({ ...row, required: event.target.checked })
                }
              />
              Required step
            </label>
          </>
        )}
      />
      {(invalid || requestError) && (
        <p role="alert" className="text-destructive text-sm">
          {invalid ?? requestError}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="bg-foreground text-background hover:bg-foreground/90"
          disabled={saving}
        >
          {saving ? "Saving…" : "Save template"}
        </Button>
      </div>
    </form>
  );
}
