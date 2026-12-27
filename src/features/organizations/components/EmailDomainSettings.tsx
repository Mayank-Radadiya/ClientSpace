"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";

function EmailDnsRecord({
  type,
  name,
  value,
  priority,
}: {
  type: string;
  name: string;
  value: string;
  priority?: number | null;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("DNS value copied.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy the DNS value manually.");
    }
  }

  return (
    <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" size="sm" className="font-mono">
            {type}
          </Badge>
          <dt className="text-foreground font-mono text-xs font-medium break-all">
            {name}
          </dt>
          {priority != null && (
            <span className="text-muted-foreground font-mono text-xs tabular-nums">
              Priority {priority}
            </span>
          )}
        </div>
        <dd className="text-muted-foreground font-mono text-xs break-all">
          {value}
        </dd>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => void handleCopy()}
        aria-label={`Copy ${type} record value`}
        className="shrink-0 self-start sm:self-center pointer-coarse:min-h-11"
      >
        {copied ? (
          <Check className="text-success size-3.5" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function EmailDomainSettings() {
  const [domain, setDomain] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const utils = trpc.useUtils();
  const settings = trpc.organizations.getEmailDomainStatus.useQuery(undefined, {
    refetchOnMount: "always",
  });
  const refreshSettings = () =>
    utils.organizations.getEmailDomainStatus.invalidate();

  const addDomain = trpc.organizations.addEmailDomain.useMutation({
    onSuccess: async () => {
      await refreshSettings();
      setDomain("");
      toast.success("Email domain added. Add the DNS records to verify it.");
    },
    onError: (error) => toast.error(error.message),
  });
  const verifyDomain = trpc.organizations.verifyEmailDomain.useMutation({
    onSuccess: async (result) => {
      await refreshSettings();
      if (result.verified) toast.success("Email domain verified.");
    },
    onError: (error) => toast.error(error.message),
  });
  const removeDomain = trpc.organizations.removeEmailDomain.useMutation({
    onSuccess: async () => {
      await refreshSettings();
      setConfirmRemove(false);
      toast.success("Email domain removed.");
    },
    onError: (error) => toast.error(error.message),
  });

  function connectDomain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    addDomain.mutate({ domain: domain.trim().toLowerCase() });
  }

  return (
    <section
      aria-label="Email domain settings"
      className="border-border bg-card space-y-5 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="bg-accent-blue-soft text-accent-blue flex size-9 shrink-0 items-center justify-center rounded-lg">
          <Mail className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-foreground text-sm font-semibold">
            Email sending domain
          </h2>
          <p className="text-muted-foreground text-sm">
            Verify a domain to send email from your agency address through
            Resend.
          </p>
        </div>
      </div>

      {!settings.isFetchedAfterMount || settings.isPending ? (
        <div role="status" className="space-y-3">
          <Skeleton className="h-4 w-36" />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-9 flex-1" />
            <Skeleton className="h-9 w-40" />
          </div>
          <span className="sr-only">Loading email domain…</span>
        </div>
      ) : settings.isError ? (
        <div
          role="alert"
          className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-lg border p-4"
        >
          <p className="text-foreground text-sm font-medium">
            Couldn’t load the email domain.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => settings.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : settings.data.configured ? (
        <div className="space-y-4">
          <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-foreground font-mono text-sm font-medium break-all">
                {settings.data.domain}
              </p>
              <p className="text-muted-foreground text-xs">
                {settings.data.verified
                  ? "Verified for outbound email"
                  : "Waiting for DNS verification"}
              </p>
            </div>
            <Badge variant={settings.data.verified ? "success" : "warning"}>
              {settings.data.verified ? "Verified" : "Pending DNS"}
            </Badge>
          </div>

          {!settings.data.verified && (
            <div className="space-y-3">
              {settings.data.records?.length ? (
                <dl className="border-border bg-muted/40 divide-border divide-y rounded-lg border px-4 py-3">
                  {settings.data.records.map((record) => (
                    <EmailDnsRecord
                      key={`${record.type}-${record.name}-${record.value}`}
                      type={record.type}
                      name={record.name}
                      value={record.value}
                      priority={record.priority}
                    />
                  ))}
                </dl>
              ) : (
                <p className="text-muted-foreground text-sm">
                  DNS records are currently unavailable.
                </p>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => verifyDomain.mutate({})}
                disabled={verifyDomain.isPending || removeDomain.isPending}
                className="pointer-coarse:min-h-11"
              >
                {verifyDomain.isPending ? "Verifying…" : "Verify email domain"}
              </Button>
            </div>
          )}

          {confirmRemove ? (
            <div className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-lg border p-4">
              <p className="text-foreground text-sm">
                Remove <span className="font-mono">{settings.data.domain}</span>{" "}
                as an email sending domain?
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={removeDomain.isPending}
                  onClick={() => removeDomain.mutate({})}
                >
                  {removeDomain.isPending ? "Removing…" : "Confirm removal"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={removeDomain.isPending}
                  onClick={() => setConfirmRemove(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmRemove(true)}
              className="pointer-coarse:min-h-11"
            >
              Remove email domain
            </Button>
          )}
        </div>
      ) : (
        <form className="space-y-2" onSubmit={connectDomain}>
          <Label className="text-xs font-medium" htmlFor="email-domain">
            Sending hostname
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="email-domain"
              placeholder="mail.youragency.com"
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              maxLength={253}
              required
              className="font-mono text-sm"
            />
            <Button
              type="submit"
              disabled={addDomain.isPending}
              className="shrink-0 pointer-coarse:min-h-11"
            >
              {addDomain.isPending ? "Connecting…" : "Connect email domain"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
