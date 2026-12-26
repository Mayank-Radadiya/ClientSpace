"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAppOrigin } from "@/lib/app-url";
import { trpc } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/client";
import { EmailDomainSettings } from "./EmailDomainSettings";

type PortalSettings = RouterOutputs["customDomain"]["getDomainSettings"];

export function CustomDomainSettings({
  initialSettings,
}: {
  initialSettings: PortalSettings;
}) {
  return (
    <Tabs defaultValue="portal">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="portal" className="text-sm">
          Portal domain
        </TabsTrigger>
        <TabsTrigger value="email" className="text-sm">
          Email domain
        </TabsTrigger>
      </TabsList>
      <TabsContent value="portal" className="mt-4">
        <PortalDomainSettings initialSettings={initialSettings} />
      </TabsContent>
      <TabsContent value="email" className="mt-4">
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
      <div role="alert" className="bg-card space-y-3 rounded-lg border p-5">
        <p className="text-sm">Couldn’t load the portal domain.</p>
        <Button
          variant="outline"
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
      className="bg-card space-y-5 rounded-lg border p-5"
    >
      <p className="text-muted-foreground text-sm">
        Give clients a branded web address for their portal.
      </p>
      {!customDomain && currentSettings.plan === "starter" && (
        <p className="text-sm">
          A Pro plan or higher is required to connect a portal domain.
        </p>
      )}
      {!customDomain && currentSettings.plan !== "starter" && (
        <form className="space-y-2" onSubmit={connectDomain}>
          <label className="text-sm font-medium" htmlFor="portal-domain">
            Portal hostname
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="portal-domain"
              placeholder="portal.youragency.com"
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              maxLength={253}
              required
            />
            <Button type="submit" disabled={addDomain.isPending}>
              {addDomain.isPending ? "Connecting…" : "Connect portal domain"}
            </Button>
          </div>
        </form>
      )}

      {customDomain && (
        <>
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {active ? (
                <a className="underline" href={`https://${customDomain}`}>
                  {customDomain}
                </a>
              ) : (
                customDomain
              )}
            </p>
            <p className="text-muted-foreground text-sm">
              {active ? "Verified and active" : "Waiting for DNS verification"}
            </p>
          </div>
          {!active && (
            <div className="space-y-3">
              <p className="text-sm">Add these records at your DNS provider.</p>
              <dl className="bg-muted space-y-2 rounded-md p-3 font-mono text-xs break-all">
                <div>
                  <dt className="font-semibold">CNAME · {customDomain}</dt>
                  <dd>{records?.cnameTarget ?? "cname.vercel-dns.com"}</dd>
                </div>
                {records?.txtRecord && (
                  <div>
                    <dt className="font-semibold">
                      TXT · {records.txtRecord.name}
                    </dt>
                    <dd>{records.txtRecord.value}</dd>
                  </div>
                )}
              </dl>
              {(checkStatus.error || customDomainError) && (
                <p role="alert" className="text-destructive text-sm">
                  {checkStatus.error?.message ?? customDomainError}
                </p>
              )}
              <Button
                variant="outline"
                disabled={checkStatus.isPending || removeDomain.isPending}
                onClick={() => verify()}
              >
                {checkStatus.isPending ? "Checking…" : "Check DNS status"}
              </Button>
            </div>
          )}
          {confirmRemove ? (
            <div className="space-y-2">
              <p className="text-sm">
                Remove {customDomain} from your client portal?
              </p>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  disabled={removeDomain.isPending}
                  onClick={() => removeDomain.mutate()}
                >
                  {removeDomain.isPending ? "Removing…" : "Confirm removal"}
                </Button>
                <Button
                  variant="ghost"
                  disabled={removeDomain.isPending}
                  onClick={() => setConfirmRemove(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setConfirmRemove(true)}>
              Remove portal domain
            </Button>
          )}
        </>
      )}
      <p className="text-muted-foreground text-sm">
        Default portal address{" "}
        <a className="break-all underline" href={defaultPortal}>
          {defaultPortal}
        </a>
      </p>
    </section>
  );
}
