"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import styles from "./messages.module.css";
import {
  MAX_MESSAGE_LENGTH,
  MAX_SUBJECT_LENGTH,
  type MessagingWorkspace,
} from "../schemas";

function RecipientOptions({
  kind,
  workspace,
  clientId,
  value,
  onChange,
}: {
  kind: "clients" | "projects";
  workspace: MessagingWorkspace;
  clientId?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const label = kind === "clients" ? "Client" : "Project";
  const query = trpc.messages.composeOptions.useInfiniteQuery(
    { kind, clientId, search, workspace },
    {
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    },
  );
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  function findRecipients() {
    onChange("");
    setSearch(draft.trim());
  }

  return (
    <div className="space-y-2">
      <label htmlFor={kind} className="block text-sm font-medium">
        {label}
        {kind === "projects" && " (optional)"}
      </label>
      <select
        id={kind}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={kind === "clients"}
        className="bg-background border-control transition-control hover:border-accent-blue h-9 w-full rounded-md border px-2 text-base sm:text-sm"
      >
        <option value="">
          {query.isPending
            ? "Loading…"
            : kind === "projects"
              ? "No project"
              : "Select a client"}
        </option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name || "Unnamed client"}
          </option>
        ))}
      </select>
      {query.isError && (
        <p role="alert" className="text-sm">
          Couldn’t load {kind}.{" "}
          <button
            type="button"
            className="text-link focus-visible:outline-ring rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {!query.isPending && !query.isError && !items.length && (
        <p className="text-muted-foreground text-xs">No {kind} found.</p>
      )}
      {(query.hasNextPage || search) && (
        <div className="flex flex-wrap gap-2">
          <Input
            value={draft}
            maxLength={160}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              findRecipients();
            }}
            className="min-w-24 flex-1"
            placeholder={`Find ${kind}`}
            aria-label={`Find ${kind}`}
          />
          <Button type="button" variant="outline" onClick={findRecipients}>
            Find
          </Button>
          {query.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              Load more
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function NewThreadDialog({
  portal,
  accent,
  workspace,
  onClose,
  onCreate,
  onRestoreFocus,
}: {
  portal: boolean;
  accent?: CSSProperties;
  workspace: MessagingWorkspace;
  onClose: () => void;
  onCreate: (id: string) => void;
  onRestoreFocus: () => HTMLElement | null;
}) {
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const create = trpc.messages.createThread.useMutation({
    onSuccess: ({ id }) => {
      toast.success("Conversation started.");
      onCreate(id);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !create.isPending &&
      subject.trim() &&
      body.trim() &&
      (portal || clientId)
    )
      create.mutate({
        workspace,
        clientId: clientId || undefined,
        projectId: projectId || undefined,
        subject,
        body,
      });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !create.isPending) onClose();
      }}
    >
      <DialogContent
        className={cn(
          styles.dialog,
          "max-h-[90dvh] overflow-y-auto shadow-(--shadow-popover)",
        )}
        style={accent}
        data-brand={Boolean(accent) || undefined}
        finalFocus={onRestoreFocus}
      >
        <DialogHeader>
          <DialogTitle>New message</DialogTitle>
          <DialogDescription>
            {portal
              ? "Start a conversation with your agency."
              : "Start a conversation with a client."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4 px-6 pb-6">
          {!portal && (
            <RecipientOptions
              kind="clients"
              workspace={workspace}
              value={clientId}
              onChange={(value) => {
                setClientId(value);
                setProjectId("");
              }}
            />
          )}
          {(portal || clientId) && (
            <RecipientOptions
              key={clientId}
              kind="projects"
              workspace={workspace}
              clientId={clientId || undefined}
              value={projectId}
              onChange={setProjectId}
            />
          )}
          <div className="space-y-2">
            <label
              className="block text-sm font-medium"
              htmlFor="message-subject"
            >
              Subject
            </label>
            <Input
              id="message-subject"
              maxLength={MAX_SUBJECT_LENGTH}
              value={subject}
              required
              onChange={(event) => setSubject(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="message-body">
              Message
            </label>
            <Textarea
              id="message-body"
              maxLength={MAX_MESSAGE_LENGTH}
              value={body}
              required
              onChange={(event) => setBody(event.target.value)}
              className="[&_textarea]:min-h-24"
            />
          </div>
          {create.isError && (
            <p className="text-destructive text-sm" role="alert">
              {create.error.data?.code === "TOO_MANY_REQUESTS"
                ? "Please wait a minute before sending again."
                : create.error.data?.code === "SERVICE_UNAVAILABLE"
                  ? "Messaging is temporarily busy. Try again shortly."
                  : "Couldn’t start the conversation. Check the recipient and try again."}
            </p>
          )}
          <DialogFooter variant="bare" className="px-0 pb-0">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={create.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className={styles.accent}
              disabled={
                create.isPending ||
                !subject.trim() ||
                !body.trim() ||
                (!portal && !clientId)
              }
            >
              {create.isPending ? "Sending…" : "Send message"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
