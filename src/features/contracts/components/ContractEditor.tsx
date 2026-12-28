"use client";

// src/features/contracts/components/ContractEditor.tsx
// Rich-text contract editor using TipTap with:
//   - Bold, Italic, Headings, Lists, Horizontal Rule
//   - Placeholder chip insertion from toolbar dropdown
//   - Preview mode (resolves {{placeholders}} with actual data)
//   - Autosave: debounced 1.5s, shows "Saving…" / "Saved ✓" indicator

import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";
import { PLACEHOLDERS, resolvePlaceholders } from "../schemas";
import type { PlaceholderKey } from "../schemas";
import { cn } from "@/lib/utils";
import styles from "./contract-document.module.css";
import {
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Minus,
  ChevronDown,
  Eye,
  Pencil,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

interface PlaceholderData {
  client_name?: string;
  project_name?: string;
  contract_value?: string;
  start_date?: string;
  agency_name?: string;
}

interface ContractEditorProps {
  contractId: string;
  initialHtml: string;
  readOnly?: boolean;
  resolvedData?: PlaceholderData;
  ref?: Ref<ContractEditorHandle>;
}

export interface ContractEditorHandle {
  flushPendingEdits: () => Promise<void>;
  leave: (navigate: () => void) => Promise<void>;
  setEditingLocked: (locked: boolean) => void;
}

// ─── Save state indicator ─────────────────────────────────────────────────────

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const documentStyle = cn(
  styles.document,
  "mx-auto min-h-[25rem] w-full px-4 py-5 sm:px-8 sm:py-7",
);

const SAVE_INDICATOR: Record<SaveState, { text: string; className: string }> = {
  idle: { text: "", className: "" },
  dirty: { text: "Unsaved changes", className: "text-muted-foreground" },
  saving: { text: "Saving…", className: "text-muted-foreground" },
  saved: { text: "Saved ✓", className: "text-success" },
  error: { text: "Save failed", className: "text-danger" },
};

// ─── Editor Component ─────────────────────────────────────────────────────────

export function ContractEditor({
  contractId,
  initialHtml,
  readOnly = false,
  resolvedData = {},
  ref,
}: ContractEditorProps) {
  const [previewMode, setPreviewMode] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [showPlaceholderMenu, setShowPlaceholderMenu] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const pendingEdit = useRef<{ bodyHtml: string } | null>(null);
  const inFlightSave = useRef<Promise<void> | null>(null);
  const leaving = useRef(false);
  const utils = trpc.useUtils();
  const { mutateAsync: updateContract } = trpc.contracts.update.useMutation({
    async onSuccess({ bodyHtml }) {
      if (bodyHtml === undefined) return;
      await utils.contracts.getById.cancel({ contractId });
      utils.contracts.getById.setData({ contractId }, (draft) =>
        draft?.status === "draft" ? { ...draft, bodyHtml } : draft,
      );
    },
  });

  const flushPendingEdits = useCallback(async () => {
    clearTimeout(saveTimerRef.current);

    while (pendingEdit.current) {
      if (!inFlightSave.current) {
        const edit = pendingEdit.current;
        setSaveState("saving");
        inFlightSave.current = updateContract({ contractId, ...edit })
          .then(() => {
            if (pendingEdit.current === edit) {
              pendingEdit.current = null;
              setSaveState("saved");
            }
          })
          .catch((error: unknown) => {
            setSaveState("error");
            throw error;
          })
          .finally(() => {
            inFlightSave.current = null;
          });
      }

      // Save in order so an earlier request can never overwrite a later edit.
      await inFlightSave.current;
    }
  }, [contractId, updateContract]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Placeholder.configure({ placeholder: "Start drafting your contract…" }),
    ],
    content: initialHtml,
    immediatelyRender: false,
    editable: !readOnly && !previewMode,
    editorProps: {
      attributes: {
        class: `${documentStyle} focus-visible:outline-offset-[-2px]`,
        role: "textbox",
        "aria-label": "Contract body",
        "aria-multiline": "true",
      },
    },
    onUpdate({ editor }) {
      if (readOnly) return;
      pendingEdit.current = { bodyHtml: editor.getHTML() };
      clearTimeout(saveTimerRef.current);
      if (!inFlightSave.current) setSaveState("dirty");
      saveTimerRef.current = setTimeout(() => {
        void flushPendingEdits().catch(() => {
          // Keep the failed edit queued and show the save error.
        });
      }, 1500);
    },
  });

  const leave = useCallback(
    async (navigate: () => void) => {
      if (leaving.current) return;
      leaving.current = true;
      try {
        await flushPendingEdits();
      } catch {
        if (
          !window.confirm(
            "The contract couldn’t be saved. Leave and discard your changes?",
          )
        ) {
          leaving.current = false;
          return;
        }
        clearTimeout(saveTimerRef.current);
        pendingEdit.current = null;
      }
      leaving.current = false;
      navigate();
    },
    [flushPendingEdits],
  );

  useImperativeHandle(
    ref,
    () => ({
      flushPendingEdits,
      leave,
      setEditingLocked(locked) {
        editor?.setEditable(!locked && !readOnly && !previewMode, false);
      },
    }),
    [editor, flushPendingEdits, leave, previewMode, readOnly],
  );

  const hasUnsavedChanges =
    saveState === "dirty" || saveState === "saving" || saveState === "error";

  useEffect(() => {
    if (!hasUnsavedChanges) return;

    function warnOnUnload(event: BeforeUnloadEvent) {
      if (!pendingEdit.current) return;
      event.preventDefault();
      event.returnValue = true;
    }

    function saveBeforeLink(event: MouseEvent) {
      if (
        !pendingEdit.current ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (
        !link ||
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download") ||
        link.origin !== window.location.origin ||
        (link.pathname === window.location.pathname &&
          link.search === window.location.search)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      // Replay after saving so the owning Link still runs its navigation handlers.
      void leave(() => link.click());
    }

    window.addEventListener("beforeunload", warnOnUnload);
    document.addEventListener("click", saveBeforeLink, true);
    return () => {
      window.removeEventListener("beforeunload", warnOnUnload);
      document.removeEventListener("click", saveBeforeLink, true);
    };
  }, [hasUnsavedChanges, leave]);

  useEffect(
    () => () => {
      clearTimeout(saveTimerRef.current);
      if (!pendingEdit.current) return;

      const retryOnFailure = () => {
        void flushPendingEdits().catch(() => {
          toast.error("Couldn’t save the contract.", {
            id: `contract-save-${contractId}`,
            duration: Infinity,
            action: { label: "Retry save", onClick: retryOnFailure },
          });
        });
      };
      // History and programmatic navigation can unmount without clicking a link.
      retryOnFailure();
    },
    [contractId, flushPendingEdits],
  );

  // Reset "Saved" indicator after 3s
  useEffect(() => {
    if (saveState === "saved") {
      const t = setTimeout(() => setSaveState("idle"), 3000);
      return () => clearTimeout(t);
    }
  }, [saveState]);

  // Insert a placeholder chip at cursor position
  const insertPlaceholder = useCallback(
    (key: PlaceholderKey) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .insertContent(
          `<span data-placeholder="${key}" class="inline-flex items-center gap-1 rounded-md bg-accent-blue-soft text-link text-sm px-2 py-0.5 font-mono cursor-default select-none">{{${key}}}</span>`,
        )
        .run();
      setShowPlaceholderMenu(false);
    },
    [editor],
  );

  const saveIndicator = SAVE_INDICATOR[saveState];
  const resolvedHtml = previewMode
    ? resolvePlaceholders(editor?.getHTML() ?? initialHtml, resolvedData)
    : "";

  return (
    <div className="bg-card flex min-w-0 flex-col rounded-xl border shadow-(--shadow-panel)">
      <EditorToolbar
        editor={previewMode ? null : editor}
        previewMode={previewMode}
        onTogglePreview={() => setPreviewMode((current) => !current)}
        onInsertPlaceholder={insertPlaceholder}
        showPlaceholderMenu={showPlaceholderMenu}
        onTogglePlaceholderMenu={() => setShowPlaceholderMenu((v) => !v)}
        readOnly={readOnly}
      />
      {previewMode ? (
        <div
          className={documentStyle}
          dangerouslySetInnerHTML={{ __html: resolvedHtml }}
        />
      ) : (
        <EditorContent editor={editor} className="min-h-[25rem] min-w-0" />
      )}
      {saveIndicator.text && (
        <div className="flex items-center justify-between gap-2 border-t px-4 py-2">
          <span
            role="status"
            className={cn("text-xs", saveIndicator.className)}
          >
            {saveIndicator.text}
          </span>
          {hasUnsavedChanges && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void flushPendingEdits().catch(() => undefined)}
              disabled={saveState === "saving" || readOnly}
            >
              {saveState === "error" ? "Retry save" : "Save changes"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Toolbar ──────────────────────────────────────────────────────────────────

interface EditorToolbarProps {
  editor: ReturnType<typeof useEditor> | null;
  previewMode: boolean;
  onTogglePreview: () => void;
  onInsertPlaceholder: (key: PlaceholderKey) => void;
  showPlaceholderMenu: boolean;
  onTogglePlaceholderMenu: () => void;
  readOnly: boolean;
}

function EditorToolbar({
  editor,
  previewMode,
  onTogglePreview,
  onInsertPlaceholder,
  showPlaceholderMenu,
  onTogglePlaceholderMenu,
  readOnly,
}: EditorToolbarProps) {
  const marks = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current?.isActive("bold") ?? false,
      italic: current?.isActive("italic") ?? false,
      heading: current?.isActive("heading", { level: 2 }) ?? false,
      bulletList: current?.isActive("bulletList") ?? false,
      orderedList: current?.isActive("orderedList") ?? false,
    }),
  });

  return (
    <div className="bg-muted/50 relative flex flex-wrap items-center gap-1 rounded-t-xl border-b p-2">
      {/* Formatting buttons — only in edit mode */}
      {!previewMode && !readOnly && editor && (
        <>
          <ToolbarButton
            active={marks?.bold ?? false}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Bold"
          >
            <Bold size={14} />
          </ToolbarButton>
          <ToolbarButton
            active={marks?.italic ?? false}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Italic"
          >
            <Italic size={14} />
          </ToolbarButton>
          <ToolbarButton
            active={marks?.heading ?? false}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
            title="Heading"
          >
            <Heading2 size={14} />
          </ToolbarButton>
          <ToolbarButton
            active={marks?.bulletList ?? false}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Bullet list"
          >
            <List size={14} />
          </ToolbarButton>
          <ToolbarButton
            active={marks?.orderedList ?? false}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Ordered list"
          >
            <ListOrdered size={14} />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            title="Horizontal rule"
          >
            <Minus size={14} />
          </ToolbarButton>

          {/* Divider */}
          <div className="bg-border mx-1 h-5 w-px" />

          {/* Placeholder insertion dropdown */}
          <div>
            <ToolbarButton
              expanded={showPlaceholderMenu}
              onClick={onTogglePlaceholderMenu}
              title="Insert variable"
            >
              <span className="font-mono text-xs">{"{ }"}</span>
              <ChevronDown size={10} className="ml-0.5" />
            </ToolbarButton>
            {showPlaceholderMenu && (
              <div className="bg-popover text-popover-foreground absolute top-full left-2 z-20 mt-1 w-max max-w-[calc(100%-1rem)] rounded-lg border py-1 shadow-(--shadow-popover)">
                {PLACEHOLDERS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    className="hover:bg-accent-blue-soft transition-control flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm focus-visible:outline-offset-[-2px] pointer-coarse:min-h-11"
                    onClick={() => onInsertPlaceholder(key)}
                  >
                    <span className="bg-accent-blue-soft text-link rounded-sm px-1.5 py-0.5 font-mono text-xs">{`{{${key}}}`}</span>
                    <span className="text-muted-foreground">{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1" />
        </>
      )}

      {/* Preview toggle */}
      {!readOnly && (
        <ToolbarButton
          active={previewMode}
          onClick={onTogglePreview}
          title={previewMode ? "Edit mode" : "Preview mode"}
        >
          {previewMode ? <Pencil size={14} /> : <Eye size={14} />}
          <span className="ml-1 text-xs">
            {previewMode ? "Edit" : "Preview"}
          </span>
        </ToolbarButton>
      )}
    </div>
  );
}

function ToolbarButton({
  active,
  expanded,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  expanded?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        "focus-visible:outline-ring flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        active || expanded
          ? "bg-accent-blue-soft text-link"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
