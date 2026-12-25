"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc/client";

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
      className="bg-card space-y-5 rounded-lg border p-5"
    >
      <p className="text-muted-foreground text-sm">
        Verify a domain to send email from your agency address through Resend.
      </p>
      {!settings.isFetchedAfterMount || settings.isPending ? (
        <p role="status" className="text-muted-foreground text-sm">
          Loading email domain…
        </p>
      ) : settings.isError ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm">Couldn’t load the email domain.</p>
          <Button variant="outline" onClick={() => settings.refetch()}>
            Try again
          </Button>
        </div>
      ) : settings.data.configured ? (
        <>
          <div className="space-y-1">
            <p className="text-sm font-medium">{settings.data.domain}</p>
            <p className="text-muted-foreground text-sm">
              {settings.data.verified
                ? "Verified"
                : "Waiting for DNS verification"}
            </p>
          </div>
          {!settings.data.verified && (
            <>
              {settings.data.records?.length ? (
                <dl className="bg-muted space-y-3 rounded-md p-3 font-mono text-xs break-all">
                  {settings.data.records.map((record) => (
                    <div key={`${record.type}-${record.name}-${record.value}`}>
                      <dt className="font-semibold">
                        {record.type} · {record.name}
                      </dt>
                      <dd>{record.value}</dd>
                      {record.priority != null && (
                        <dd>Priority {record.priority}</dd>
                      )}
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-muted-foreground text-sm">
                  DNS records are currently unavailable.
                </p>
              )}
              <Button
                variant="outline"
                onClick={() => verifyDomain.mutate({})}
                disabled={verifyDomain.isPending || removeDomain.isPending}
              >
                {verifyDomain.isPending ? "Verifying…" : "Verify email domain"}
              </Button>
            </>
          )}
          {confirmRemove ? (
            <div className="space-y-2">
              <p className="text-sm">
                Remove {settings.data.domain} as an email sending domain?
              </p>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  disabled={removeDomain.isPending}
                  onClick={() => removeDomain.mutate({})}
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
              Remove email domain
            </Button>
          )}
        </>
      ) : (
        <form className="space-y-2" onSubmit={connectDomain}>
          <label className="text-sm font-medium" htmlFor="email-domain">
            Sending hostname
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="email-domain"
              placeholder="mail.youragency.com"
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              maxLength={253}
              required
            />
            <Button type="submit" disabled={addDomain.isPending}>
              {addDomain.isPending ? "Connecting…" : "Connect email domain"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
