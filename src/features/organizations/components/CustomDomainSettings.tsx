"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, Globe, Lock } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAppOrigin } from "@/lib/app-url";
import { trpc } from "@/trpc/client";
import type { RouterOutputs } from "@/trpc/client";
import { EmailDomainSettings } from "./EmailDomainSettings";

type PortalSettings = RouterOutputs["customDomain"]["getDomainSettings"];

function DnsRecordRow({
  type,
  name,
  value,
}: {
  type: string;
  name: string;
  value: string;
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
    <div className="border-border flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" size="sm" className="font-mono">
            {type}
          </Badge>
          <dt className="text-foreground font-mono text-xs font-medium break-all">
            {name}
          </dt>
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
        aria-label={`Copy ${type} value`}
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

export function CustomDomainSettings({
  initialSettings,
}: {
  initialSettings: PortalSettings;
}) {
  return (
    <Tabs defaultValue="portal" className="space-y-5">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="portal" className="text-sm">
          Portal domain
        </TabsTrigger>
        <TabsTrigger value="email" className="text-sm">
          Email domain
        </TabsTrigger>
      </TabsList>
      <TabsContent value="portal" className="mt-0">
        <PortalDomainSettings initialSettings={initialSettings} />
      </TabsContent>
      <TabsContent value="email" className="mt-0">
        <EmailDomainSettings />
      </TabsContent>
    </Tabs>
  );
}

function PortalDomainSettings({
  initialSettings,
}: {
  initialSettings: PortalSettings;
}) {
  const utils = trpc.useUtils();
  const [domain, setDomain] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const settings = trpc.customDomain.getDomainSettings.useQuery(undefined, {
    initialData: initialSettings,
    refetchOnMount: "always",
  });
  const refreshSettings = () =>
    utils.customDomain.getDomainSettings.invalidate();

  const addDomain = trpc.customDomain.addCustomDomain.useMutation({
    onSuccess: async () => {
      await refreshSettings();
      setDomain("");
      toast.success(
        "Portal domain connected. Add the DNS records to verify it.",
      );
    },
    onError: (error) => toast.error(error.message),
  });

  const checkStatus = trpc.customDomain.checkDomainStatus.useMutation({
    onSuccess: async (result) => {
      await refreshSettings();
      if (result.status === "active")
        toast.success("Your portal domain is active.");
    },
  });

  const removeDomain = trpc.customDomain.removeCustomDomain.useMutation({
    onSuccess: async () => {
      await refreshSettings();
      checkStatus.reset();
      setConfirmRemove(false);
      toast.success("Portal domain removed.");
    },
    onError: (error) => toast.error(error.message),
  });

  const currentSettings = settings.isFetchedAfterMount
    ? settings.data
    : initialSettings;
  const {
    customDomain,
    customDomainVerified,
    customDomainStatus,
    customDomainError,
  } = currentSettings;
  const active = customDomainVerified && customDomainStatus === "active";
  const shouldPoll =
    Boolean(customDomain) &&
    !active &&
    !settings.isError &&
    !removeDomain.isPending &&
    !checkStatus.isError;
  const { mutate: verify } = checkStatus;

  useEffect(() => {
    if (!shouldPoll || checkStatus.isPending) return;
    const timeout = setTimeout(() => verify(), 30_000);
    return () => clearTimeout(timeout);
  }, [shouldPoll, checkStatus.isPending, verify]);

  if (settings.isError) {
    return (
      <div
        role="alert"
        className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-xl border p-5"
      >
        <p className="text-foreground text-sm font-medium">
          Couldn’t load the portal domain.
        </p>
        <Button
          variant="outline"
          size="sm"
          disabled={settings.isFetching}
          onClick={() => settings.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  const verification = checkStatus.data;
  const records =
    verification && verification.status !== "none" ? verification : null;
  const defaultPortal = `${getAppOrigin()}/portal`;

  function connectDomain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    addDomain.mutate({ domain });
  }

  return (
    <section
      aria-label="Portal domain settings"
      className="border-border bg-card space-y-5 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="bg-accent-blue-soft text-accent-blue flex size-9 shrink-0 items-center justify-center rounded-lg">
          <Globe className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-foreground text-sm font-semibold">
            Client portal hostname
          </h2>
          <p className="text-muted-foreground text-sm">
            Give clients a branded web address for their portal.
          </p>
        </div>
      </div>

      {!customDomain && currentSettings.plan === "starter" && (
        <div className="border-border bg-muted/40 flex items-start gap-3 rounded-lg border p-4">
          <Lock
            className="text-muted-foreground mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-foreground text-sm">
            A Pro plan or higher is required to connect a portal domain.
          </p>
        </div>
      )}

      {!customDomain && currentSettings.plan !== "starter" && (
        <form className="space-y-2" onSubmit={connectDomain}>
          <Label className="text-xs font-medium" htmlFor="portal-domain">
            Portal hostname
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="portal-domain"
              placeholder="portal.youragency.com"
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
              {addDomain.isPending ? "Connecting…" : "Connect portal domain"}
            </Button>
          </div>
        </form>
      )}

      {customDomain && (
        <div className="space-y-4">
          <div className="border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-foreground font-mono text-sm font-medium break-all">
                {active ? (
                  <a
                    className="text-link inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    href={`https://${customDomain}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {customDomain}
                    <ExternalLink className="size-3.5 shrink-0" />
                  </a>
                ) : (
                  customDomain
                )}
              </p>
              <p className="text-muted-foreground text-xs">
                {active
                  ? "Verified and serving your client portal"
                  : "Waiting for DNS verification"}
              </p>
            </div>
            <Badge variant={active ? "success" : "warning"}>
              {active ? "Active" : "Pending DNS"}
            </Badge>
          </div>

          {!active && (
            <div className="space-y-3">
              <p className="text-foreground text-sm font-medium">
                Add these records at your DNS provider
              </p>
              <dl className="border-border bg-muted/40 divide-border divide-y rounded-lg border px-4 py-3">
                <DnsRecordRow
                  type="CNAME"
                  name={customDomain}
                  value={records?.cnameTarget ?? "cname.vercel-dns.com"}
                />
                {records?.txtRecord && (
                  <DnsRecordRow
                    type="TXT"
                    name={records.txtRecord.name}
                    value={records.txtRecord.value}
                  />
                )}
              </dl>
              {(checkStatus.error || customDomainError) && (
                <p role="alert" className="text-danger text-sm">
                  {checkStatus.error?.message ?? customDomainError}
                </p>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={checkStatus.isPending || removeDomain.isPending}
                onClick={() => verify()}
                className="pointer-coarse:min-h-11"
              >
                {checkStatus.isPending ? "Checking…" : "Check DNS status"}
              </Button>
            </div>
          )}

          {confirmRemove ? (
            <div className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-lg border p-4">
              <p className="text-foreground text-sm">
                Remove <span className="font-mono">{customDomain}</span> from
                your client portal?
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={removeDomain.isPending}
                  onClick={() => removeDomain.mutate()}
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
              Remove portal domain
            </Button>
          )}
        </div>
      )}

      <div className="border-border border-t pt-4">
        <p className="text-muted-foreground text-xs">
          Default portal address:{" "}
          <a
            className="text-link font-mono break-all underline-offset-4 hover:underline"
            href={defaultPortal}
          >
            {defaultPortal}
          </a>
        </p>
      </div>
    </section>
  );
}
