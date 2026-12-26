"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc/client";
import { SHARE_LINK_PAGE_SIZE, type ShareTarget } from "../schemas";
import { ShareLinkForm } from "./ShareLinkForm";

const dateLabel = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function statusOf(link: {
  revokedAt: Date | null;
  expiresAt: Date | null;
  maxViews: number | null;
  viewCount: number | null;
}) {
  if (link.revokedAt) return "Revoked";
  if (link.expiresAt && link.expiresAt.getTime() <= Date.now())
    return "Expired";
  if (link.maxViews !== null && (link.viewCount ?? 0) >= link.maxViews)
    return "View limit reached";
  return "Active";
}

function ShareLinkList({ target }: { target: ShareTarget }) {
  const [offset, setOffset] = useState(0);
  const items = trpc.shareLinks.listLinks.useQuery({ ...target, offset });
  const utils = trpc.useUtils();
  const revoke = trpc.shareLinks.revokeLink.useMutation({
    onSuccess: () => {
      toast.success("Share link revoked");
      void utils.shareLinks.listLinks.invalidate(target);
    },
    onError: () =>
      toast.error("The share link couldn’t be revoked. Try again."),
  });

  return (
    <section
      aria-label="Existing share links"
      className="border-border space-y-3 border-t pt-5"
    >
      <h3 className="text-sm font-semibold">Existing links</h3>
      {items.isPending ? (
        <div
          role="status"
          aria-label="Loading existing links"
          className="space-y-2"
        >
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : items.isError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-destructive text-sm">
            The existing links couldn’t load.
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void items.refetch()}
            disabled={items.isFetching}
          >
            Retry
          </Button>
        </div>
      ) : items.data.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No share links yet. Create one above.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {items.data.slice(0, SHARE_LINK_PAGE_SIZE).map((link) => {
            const status = statusOf(link);
            const created = dateLabel.format(link.createdAt);
            return (
              <li
                key={link.id}
                className="flex items-start justify-between gap-3 py-3 first:pt-0"
              >
                <div className="min-w-0 space-y-1 text-sm">
                  <p className="font-medium">{status}</p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {link.viewCount ?? 0}
                    {link.maxViews !== null && ` / ${link.maxViews}`} views
                    <span aria-hidden="true"> · </span> Created {created}
                  </p>
                  {link.expiresAt && (
                    <p className="text-muted-foreground text-xs tabular-nums">
                      Expires {dateLabel.format(link.expiresAt)}
                    </p>
                  )}
                </div>
                {!link.revokedAt && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={revoke.isPending}
                    aria-label={`Revoke link created ${created}`}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Revoke this link? Anyone using it will lose access.",
                        )
                      ) {
                        revoke.mutate({ id: link.id });
                      }
                    }}
                  >
                    Revoke
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(offset > 0 || (items.data?.length ?? 0) > SHARE_LINK_PAGE_SIZE) && (
        <nav aria-label="Share link pages" className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={offset === 0}
            onClick={() => setOffset(offset - SHARE_LINK_PAGE_SIZE)}
          >
            Newer
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={(items.data?.length ?? 0) <= SHARE_LINK_PAGE_SIZE}
            onClick={() => setOffset(offset + SHARE_LINK_PAGE_SIZE)}
          >
            Older
          </Button>
        </nav>
      )}
    </section>
  );
}

export function ShareLinksDialog({ entityType, entityId }: ShareTarget) {
  const [open, setOpen] = useState(false);
  const target = { entityType, entityId };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Link2 aria-hidden="true" />
        Share links
      </DialogTrigger>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Share links</DialogTitle>
          <DialogDescription>
            Give someone read-only access to this {entityType}. Anyone with the
            link can open it unless you add a password.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-5">
          {open && (
            <>
              <ShareLinkForm target={target} />
              <ShareLinkList target={target} />
            </>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
