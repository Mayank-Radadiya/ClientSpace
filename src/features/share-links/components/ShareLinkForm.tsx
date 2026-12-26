"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc/client";
import { createShareLinkSchema, type ShareTarget } from "../schemas";

export function ShareLinkForm({ target }: { target: ShareTarget }) {
  const id = useId();
  const urlInput = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const utils = trpc.useUtils();
  const create = trpc.shareLinks.createLink.useMutation({ gcTime: 0 });

  useEffect(() => {
    if (url) urlInput.current?.focus();
  }, [url]);

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const expiry = String(form.get("expiresAt") ?? "");
    const date = new Date(expiry);
    const maxViews = String(form.get("maxViews") ?? "");
    const password = String(form.get("password") ?? "");
    const parsed = createShareLinkSchema.safeParse({
      ...target,
      expiresAt: expiry
        ? Number.isFinite(date.getTime())
          ? date.toISOString()
          : expiry
        : undefined,
      maxViews: maxViews ? Number(maxViews) : undefined,
      password: password || undefined,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Check the link options and try again.",
      );
      return;
    }

    try {
      const { token } = await create.mutateAsync(parsed.data);
      setUrl(new URL(`/share/${token}`, window.location.origin).href);
      void utils.shareLinks.listLinks.invalidate(target);
    } catch {
      setError("The share link couldn’t be created. Try again.");
    } finally {
      create.reset();
    }
  }

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Share link copied");
    } catch {
      urlInput.current?.focus();
      urlInput.current?.select();
      toast.error("Copy the selected link to your clipboard.");
    }
  }

  if (url) {
    return (
      <div className="border-border bg-muted/40 space-y-3 rounded-lg border p-4">
        <Label htmlFor={id}>New share link</Label>
        <p className="text-muted-foreground text-sm" role="status">
          Copy this link before closing. The URL is shown only once.
        </p>
        <div className="flex min-w-0 gap-2">
          <Input
            id={id}
            ref={urlInput}
            className="min-w-0 font-mono text-xs"
            value={url}
            readOnly
          />
          <Button type="button" variant="outline" onClick={copyLink}>
            <Copy aria-hidden="true" />
            Copy
          </Button>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setUrl(null)}
        >
          Create another link
        </Button>
      </div>
    );
  }

  return (
    <form
      method="post"
      onSubmit={createLink}
      className="space-y-4"
      aria-busy={create.isPending}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor={`${id}-expiry`}>Expires at (optional)</Label>
          <Input
            className="w-full min-w-0"
            id={`${id}-expiry`}
            name="expiresAt"
            type="datetime-local"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-views`}>Max views (optional)</Label>
          <Input
            id={`${id}-views`}
            name="maxViews"
            type="number"
            min={1}
            max={2_147_483_647}
            step={1}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-password`}>Password (optional)</Label>
        <Input
          id={`${id}-password`}
          name="password"
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          aria-describedby={`${id}-password-hint`}
        />
        <p id={`${id}-password-hint`} className="text-muted-foreground text-xs">
          Use at least 8 characters.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={create.isPending}
        className="bg-foreground text-background hover:bg-foreground/85"
      >
        {create.isPending ? "Creating…" : "Create share link"}
      </Button>
    </form>
  );
}
