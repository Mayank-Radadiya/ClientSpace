"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/trpc/client";
import type { DigestItem } from "../server/drafts";
import { digestCopy, digestSummaryLimit } from "../schemas";
import { DigestContent, DigestDates } from "./DigestContent";
import { DigestStatus } from "./DigestStatus";
import styles from "./digests.module.css";

export function DigestEditor({
  digest,
  scope,
  canPublish,
  refresh,
}: {
  digest: DigestItem;
  scope: string;
  canPublish: boolean;
  refresh: () => void;
}) {
  const serverCopy = {
    summary: digest.summaryMarkdown,
    orders: digest.changeOrders.join("\n"),
  };
  const serverVersion = { revision: digest.revision, ...serverCopy };
  const [baseline, setBaseline] = useState(serverVersion);
  const [copy, setCopy] = useState(serverCopy);
  const { summary, orders } = copy;
  const [preview, setPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const parsed = digestCopy.safeParse({
    summaryMarkdown: summary,
    changeOrders: orders
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean),
  });
  const dirty = summary !== baseline.summary || orders !== baseline.orders;
  const serverIsNewer = digest.revision > baseline.revision;
  const edit = trpc.statusDigests.edit.useMutation();
  function showDelivery(
    outcome:
      | "sent"
      | "suppressed"
      | "published_email_failed"
      | "published_email_unknown",
    retry = false,
  ) {
    if (outcome === "suppressed")
      toast.info(
        retry
          ? "Email is suppressed for this recipient. The digest is available in the portal."
          : "Published to the portal. Email was suppressed for this recipient.",
      );
    else if (outcome === "published_email_unknown")
      toast.warning(
        "Delivery uncertain. Check the client's inbox before resending.",
      );
    else if (outcome === "published_email_failed")
      toast.error(
        "The digest is published. Email could not be sent. Use Retry email to try again.",
      );
    else
      toast.success(
        retry ? "Digest email sent." : "Digest published and email sent.",
      );
  }

  const publish = trpc.statusDigests.publish.useMutation({
    onSuccess({ outcome }) {
      showDelivery(outcome);
      refresh();
    },
  });
  const retryEmail = trpc.statusDigests.retryEmail.useMutation({
    onSuccess({ outcome }) {
      showDelivery(outcome, true);
      refresh();
    },
  });

  async function submit(run: () => Promise<unknown>) {
    if (submitting.current) return;
    submitting.current = true;
    try {
      await run();
    } catch {
      // Mutation errors are rendered next to the actions.
    } finally {
      submitting.current = false;
    }
  }
  const draft = digest.status === "draft";
  const showingPreview = preview || !draft;
  const payload = { scope, id: digest.id, revision: baseline.revision };
  const busy = edit.isPending || publish.isPending || retryEmail.isPending;
  const conflict =
    edit.error?.data?.code === "CONFLICT" ||
    publish.error?.data?.code === "CONFLICT";
  const changed = conflict || (serverIsNewer && dirty);

  if (serverIsNewer && !dirty && !busy && !conflict) {
    setBaseline(serverVersion);
    setCopy(serverCopy);
  }

  function reconcile(keepEdits: boolean) {
    setBaseline(serverVersion);
    if (!keepEdits) setCopy(serverCopy);
    edit.reset();
    publish.reset();
  }

  async function saveDraft() {
    if (!parsed.success || !dirty || changed) return;
    const result = await edit.mutateAsync({ ...payload, ...parsed.data });
    const acknowledged = {
      revision: result.revision,
      summary: parsed.data.summaryMarkdown,
      orders: parsed.data.changeOrders.join("\n"),
    };
    setBaseline(acknowledged);
    setCopy((current) => ({
      summary:
        current.summary === summary ? acknowledged.summary : current.summary,
      orders: current.orders === orders ? acknowledged.orders : current.orders,
    }));
    toast.success("Draft saved.");
    refresh();
  }

  return (
    <section
      aria-labelledby="digest-project"
      className={cn(styles.panel, "space-y-5 p-4 sm:p-5")}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2
            id="digest-project"
            ref={heading}
            tabIndex={-1}
            className="text-lg font-semibold wrap-anywhere"
          >
            {digest.projectName}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <DigestDates {...digest} />
            <DigestStatus status={digest.status} />
          </div>
        </div>
        {draft && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setPreview(!preview)}
          >
            {preview ? "Back to edit" : "Preview"}
          </Button>
        )}
      </header>
      {showingPreview ? (
        <div className="bg-background rounded-xl border p-4 sm:p-5">
          <DigestContent
            summaryMarkdown={summary}
            changeOrders={orders.split("\n").filter((item) => item.trim())}
          />
        </div>
      ) : (
        <form
          id="digest-copy"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(saveDraft);
          }}
        >
          <label className="grid gap-1.5 text-xs font-medium">
            Summary
            <Textarea
              required
              rows={7}
              className="[&_textarea]:min-h-32 [&_textarea]:leading-relaxed"
              maxLength={digestSummaryLimit}
              value={summary}
              onChange={(event) => {
                const summary = event.target.value;
                setCopy((current) => ({ ...current, summary }));
              }}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium">
            Change orders
            <Textarea
              rows={4}
              className="[&_textarea]:min-h-20 [&_textarea]:leading-relaxed"
              maxLength={10_020}
              aria-describedby="orders-format"
              value={orders}
              onChange={(event) => {
                const orders = event.target.value;
                setCopy((current) => ({ ...current, orders }));
              }}
            />
            <span id="orders-format" className="text-muted-foreground text-xs">
              Enter one request per line, up to 20 requests and 500 characters
              per request.
            </span>
          </label>
        </form>
      )}
      {draft && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {!showingPreview && (
            <Button
              form="digest-copy"
              type="submit"
              disabled={!dirty || !parsed.success || busy || changed}
            >
              {edit.isPending ? "Saving…" : "Save draft"}
            </Button>
          )}
          {canPublish && (
            <AlertDialog
              open={confirming}
              onOpenChange={(open) => {
                if (!publish.isPending) setConfirming(open);
              }}
            >
              <AlertDialogTrigger
                render={
                  <Button
                    type="button"
                    variant={showingPreview ? "default" : "outline"}
                  />
                }
                disabled={
                  dirty ||
                  busy ||
                  changed ||
                  digest.revision !== baseline.revision
                }
              >
                Send digest
              </AlertDialogTrigger>
              <AlertDialogPopup>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Publish and notify the client?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    The saved digest will become visible in the client portal.
                    The client will receive an email with a link if delivery is
                    available.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="[&_button]:pointer-coarse:min-h-11 [&_button]:pointer-coarse:min-w-11">
                  <AlertDialogClose
                    render={<Button type="button" variant="outline" />}
                    disabled={publish.isPending}
                  >
                    Cancel
                  </AlertDialogClose>
                  <Button
                    type="button"
                    disabled={publish.isPending}
                    onClick={() =>
                      void submit(async () => {
                        try {
                          if (digest.reviewHash)
                            await publish.mutateAsync({
                              scope,
                              id: digest.id,
                              reviewHash: digest.reviewHash,
                            });
                        } finally {
                          setConfirming(false);
                        }
                      })
                    }
                  >
                    {publish.isPending ? "Sending…" : "Publish and send"}
                  </Button>
                </AlertDialogFooter>
              </AlertDialogPopup>
            </AlertDialog>
          )}
        </div>
      )}
      {dirty && !parsed.success && (
        <p role="alert" className="text-destructive text-sm">
          Add a summary and check the change order limits.
        </p>
      )}
      {!draft &&
        canPublish &&
        (!digest.emailOutcome || digest.emailOutcome === "email_failed") && (
          <div
            className={cn(
              "space-y-2 rounded-md border p-3",
              digest.emailOutcome === "email_failed"
                ? "bg-danger-soft text-danger"
                : "bg-muted text-foreground",
            )}
          >
            <p role="status" className="text-sm">
              {digest.emailOutcome === "email_failed"
                ? "The digest is published. Email could not be sent."
                : "The digest is published. No email delivery is recorded."}
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void submit(() =>
                  retryEmail.mutateAsync({ scope, id: digest.id }),
                )
              }
            >
              {retryEmail.isPending ? "Sending…" : "Retry email"}
            </Button>
          </div>
        )}
      {!draft && canPublish && digest.emailOutcome === "email_unknown" && (
        <div className="bg-warning-soft space-y-2 rounded-md border p-3">
          <p role="status" className="text-warning text-sm">
            Delivery uncertain. Check the client’s inbox before resending.
          </p>
          <AlertDialog
            open={confirming}
            onOpenChange={(open) => {
              if (!retryEmail.isPending) setConfirming(open);
            }}
          >
            <AlertDialogTrigger
              render={<Button type="button" variant="outline" />}
              disabled={busy}
            >
              Review resend
            </AlertDialogTrigger>
            <AlertDialogPopup>
              <AlertDialogHeader>
                <AlertDialogTitle>Resend digest email?</AlertDialogTitle>
                <AlertDialogDescription>
                  The earlier email may have reached the client. Check the
                  client’s inbox before confirming. Resending can deliver a
                  second copy.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="[&_button]:pointer-coarse:min-h-11 [&_button]:pointer-coarse:min-w-11">
                <AlertDialogClose
                  render={<Button type="button" variant="outline" />}
                  disabled={retryEmail.isPending}
                >
                  Cancel
                </AlertDialogClose>
                <Button
                  type="button"
                  disabled={retryEmail.isPending}
                  onClick={() =>
                    void submit(async () => {
                      try {
                        await retryEmail.mutateAsync({
                          scope,
                          id: digest.id,
                          confirmResendAfterUnknown: true,
                        });
                      } finally {
                        setConfirming(false);
                      }
                    })
                  }
                >
                  {retryEmail.isPending ? "Sending…" : "Confirm resend"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogPopup>
          </AlertDialog>
        </div>
      )}
      {!draft && canPublish && digest.emailOutcome === "email_unavailable" && (
        <p role="status" className="text-muted-foreground text-sm">
          Delivery history could not be verified. Contact an administrator.
        </p>
      )}
      {(edit.error || publish.error || retryEmail.error) && (
        <p
          role="alert"
          className="text-danger bg-danger-soft rounded-md border p-3 text-sm"
        >
          {(edit.error ?? publish.error ?? retryEmail.error)?.message}
        </p>
      )}
      {changed && (
        <div className="space-y-2">
          <p role="status" className="text-muted-foreground text-sm">
            This digest changed elsewhere.
            {dirty && " Your edits are still here."}
          </p>
          {serverIsNewer ? (
            <div className="flex flex-wrap gap-2">
              {draft && dirty && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => reconcile(true)}
                >
                  Keep my edits
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => reconcile(false)}
              >
                Load latest version
              </Button>
            </div>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={refresh}>
              Refresh digest
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
