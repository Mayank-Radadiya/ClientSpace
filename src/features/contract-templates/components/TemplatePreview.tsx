"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/lib/hooks/useDebounce";
import { trpc, type RouterInputs } from "@/trpc/client";
import { maxLibraryHtmlLength } from "../lib/variables";
import { previewTemplateSource } from "../server/preview-action";

type Choice = { id: string; label: string };
type MergeInput =
  RouterInputs["contractTemplates"]["createContractFromTemplate"];
type Source = { templateId: string; canCreate: boolean } | { bodyHtml: string };

const warningMessage = {
  missing: "needs a value.",
  unknown: "is unknown.",
  attribute: "must be placed in document text. The attribute was removed.",
  split: "is split by HTML formatting. Keep the variable together.",
};

export function TemplatePreview(source: Source) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const id = useId();
  const [client, setClient] = useState<Choice>();
  const [project, setProject] = useState<Choice>();
  const [clientSearch, setClientSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [total, setTotal] = useState("");
  const [currency, setCurrency] = useState<MergeInput["currency"]>();
  const clients = trpc.contractTemplates.listClients.useQuery({
    search: useDebounce(clientSearch, 250),
  });
  const projects = trpc.contractTemplates.listProjects.useQuery(
    { clientId: client?.id ?? "", search: useDebounce(projectSearch, 250) },
    { enabled: !!client },
  );
  const [whole, fractional = ""] = total.split(".");
  const cents = Number(whole) * 100 + Number(fractional.padEnd(2, "0"));
  const validTotal =
    !total || (/^\d+(?:\.\d{1,2})?$/.test(total) && cents <= 2_147_483_647);
  const totalCents = total && validTotal ? cents : undefined;
  const clientId = client?.id;
  const projectId = project?.id;
  const templateId = "templateId" in source ? source.templateId : undefined;
  const bodyHtml = "bodyHtml" in source ? source.bodyHtml : "";
  const liveBody = useDebounce(bodyHtml, 250);
  const liveTotal = useDebounce(totalCents, 250);
  const selection = { clientId, projectId, totalCents: liveTotal, currency };
  const savedSelection = { templateId: templateId ?? "", ...selection };
  const savedPreview = trpc.contractTemplates.preview.useQuery(savedSelection, {
    enabled: !!templateId && validTotal,
    retry: false,
  });
  const editingPreview = useQuery({
    queryKey: ["contract-template-source", id, liveBody, selection],
    enabled:
      !templateId &&
      validTotal &&
      !!liveBody &&
      liveBody.length <= maxLibraryHtmlLength,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const result = await previewTemplateSource({
        bodyHtml: liveBody,
        ...selection,
      });
      if (result.status !== "ready") {
        const message = {
          invalid: "Check the preview inputs and try again.",
          unauthorized: "Sign in again to load the preview.",
          unavailable: "Couldn’t load the preview.",
        }[result.status];
        throw new Error(message);
      }
      return result.data;
    },
  });
  const preview = templateId ? savedPreview : editingPreview;
  const create =
    trpc.contractTemplates.createContractFromTemplate.useMutation();
  const [navigating, setNavigating] = useState(false);
  const draftSelection =
    "canCreate" in source &&
    source.canCreate &&
    clientId &&
    validTotal &&
    totalCents === liveTotal &&
    savedPreview.isSuccess &&
    !savedPreview.isPlaceholderData
      ? { ...savedSelection, clientId }
      : null;

  async function createDraft() {
    if (!draftSelection || create.isPending || navigating) return;
    try {
      const draft = await create.mutateAsync(draftSelection);
      setNavigating(true);
      void utils.contracts.list.invalidate();
      toast.success("Draft contract created");
      router.push(draft.href);
    } catch {
      // The inline mutation error remains visible alongside the retry action.
    }
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="min-w-0 pointer-coarse:[&_input]:min-h-11"
    >
      <div className="grid gap-4 border-b p-4 sm:p-5">
        <h3
          id={`${id}-heading`}
          className="text-foreground text-base font-semibold"
        >
          Merge preview
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <RecordSelect
            label="Client"
            value={client}
            search={clientSearch}
            onSearch={setClientSearch}
            onChange={(choice) => {
              setClient(choice);
              setProject(undefined);
              setProjectSearch("");
            }}
            options={(clients.data?.items ?? []).map((row) => ({
              id: row.id,
              label: row.companyName || row.contactName || row.email,
            }))}
            hasMore={clients.data?.nextOffset != null}
            pending={clients.isPending}
            error={clients.isError}
            retry={() => void clients.refetch()}
          />
          <RecordSelect
            label="Project"
            disabled={!client}
            value={project}
            search={projectSearch}
            onSearch={setProjectSearch}
            onChange={setProject}
            options={(projects.data?.items ?? []).map((row) => ({
              id: row.id,
              label: row.name,
            }))}
            hasMore={projects.data?.nextOffset != null}
            pending={!!client && projects.isPending}
            error={projects.isError}
            retry={() => void projects.refetch()}
          />
          <div className="grid min-w-0 content-start gap-1.5">
            <label htmlFor={`${id}-total`} className="text-sm font-medium">
              Total (optional)
            </label>
            <Input
              id={`${id}-total`}
              value={total}
              inputMode="decimal"
              placeholder="0.00"
              maxLength={12}
              aria-invalid={!validTotal}
              aria-describedby={!validTotal ? `${id}-total-error` : undefined}
              className="tabular-nums"
              onChange={(event) => setTotal(event.target.value)}
            />
            {!validTotal && (
              <p id={`${id}-total-error`} className="text-destructive text-xs">
                Enter an amount up to 21,474,836.47 with up to two decimals.
              </p>
            )}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <label htmlFor={`${id}-currency`} className="text-sm font-medium">
              Currency (optional)
            </label>
            <select
              id={`${id}-currency`}
              value={currency ?? ""}
              className={selectClass}
              onChange={(event) =>
                setCurrency(
                  clients.data?.currencies.find(
                    (code) => code === event.target.value,
                  ),
                )
              }
            >
              <option value="">Choose currency</option>
              {clients.data?.currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      {!validTotal ||
      liveBody.length > maxLibraryHtmlLength ? null : !templateId &&
        !liveBody ? (
        <ContractBody source="" />
      ) : preview.isPending ? (
        <div
          role="status"
          aria-label="Loading preview"
          className="grid gap-2 p-4 sm:p-5"
        >
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : preview.isError ? (
        <Retry
          label={
            templateId
              ? "Couldn’t load the preview."
              : (editingPreview.error?.message ?? "Couldn’t load the preview.")
          }
          retry={() => void preview.refetch()}
          pending={preview.isFetching}
        />
      ) : preview.data ? (
        <>
          {preview.data.warnings.length > 0 && (
            <div
              aria-live="polite"
              className="bg-muted text-foreground mx-4 mt-4 min-w-0 rounded-md border p-3 text-sm sm:mx-5"
            >
              <p className="font-medium">Variables to review</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 wrap-anywhere">
                {preview.data.warnings.map(({ key, reason }) => (
                  <li key={`${reason}:${key}`}>
                    <code className="bg-accent-blue-soft text-link rounded-sm px-1.5 py-0.5 font-mono text-xs">{`{{${key}}}`}</code>{" "}
                    {warningMessage[reason]}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ContractBody source={preview.data.html} />
        </>
      ) : null}
      {"canCreate" in source && source.canCreate && (
        <div className="flex flex-wrap items-center gap-3 border-t p-4 sm:px-5">
          <Button
            disabled={!draftSelection || create.isPending || navigating}
            onClick={() => void createDraft()}
          >
            {create.isPending || navigating
              ? "Creating draft…"
              : "Use template"}
          </Button>
          {create.isError && (
            <p role="alert" className="text-destructive text-sm">
              {create.error.message}
            </p>
          )}
          {!clientId && (
            <p className="text-muted-foreground text-sm">
              Choose a client to create a draft.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

const selectClass =
  "bg-background text-foreground border-control enabled:hover:border-accent-blue focus-visible:outline-ring min-h-9 w-full min-w-0 rounded-md border px-2.5 text-sm shadow-(--shadow-control) focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 pointer-coarse:min-h-11";

function RecordSelect({
  label,
  value,
  search,
  onSearch,
  onChange,
  options,
  hasMore,
  pending,
  disabled,
  error,
  retry,
}: {
  label: string;
  value?: Choice;
  search: string;
  onSearch: (value: string) => void;
  onChange: (value: Choice | undefined) => void;
  options: Choice[];
  hasMore: boolean;
  pending: boolean;
  disabled?: boolean;
  error: boolean;
  retry: () => void;
}) {
  const id = useId();
  const choices =
    value && !options.some((option) => option.id === value.id)
      ? [value, ...options]
      : options;
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        className={selectClass}
        value={value?.id ?? ""}
        disabled={disabled || pending || error}
        onChange={(event) =>
          onChange(choices.find((choice) => choice.id === event.target.value))
        }
      >
        <option value="">
          {disabled
            ? "Choose a client first"
            : pending
              ? "Loading…"
              : `Choose ${label.toLowerCase()}`}
        </option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      {(hasMore || search) && (
        <Input
          type="search"
          aria-label={`Search ${label.toLowerCase()} options`}
          placeholder={`Find a ${label.toLowerCase()}`}
          value={search}
          maxLength={100}
          onChange={(event) => onSearch(event.target.value)}
        />
      )}
      {!disabled && !pending && !error && !options.length && (
        <p className="text-muted-foreground text-xs">
          {search ? "No matches." : `No ${label.toLowerCase()}s available.`}
        </p>
      )}
      {error && (
        <Retry
          label={`Couldn’t load ${label.toLowerCase()}s.`}
          pending={pending}
          retry={retry}
        />
      )}
    </div>
  );
}

export function ContractBody({ source }: { source: string }) {
  if (!source)
    return (
      <p className="text-muted-foreground p-4 text-sm sm:p-5">
        Add document text to see a preview.
      </p>
    );
  return (
    <div
      className="text-foreground [&_a]:text-link min-w-0 px-4 py-5 text-sm leading-relaxed wrap-anywhere sm:px-5 [&_a]:underline [&_blockquote]:border-l [&_blockquote]:pl-3 [&_h1]:text-xl [&_h2]:text-lg [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-3 [&_pre]:whitespace-pre-wrap [&_ul]:list-disc [&_ul]:pl-5"
      dangerouslySetInnerHTML={{ __html: source }}
    />
  );
}

export function Retry({
  label,
  retry,
  pending,
}: {
  label: string;
  retry: () => void;
  pending: boolean;
}) {
  return (
    <div
      role="alert"
      className="text-muted-foreground flex flex-wrap items-center gap-3 p-3 text-sm"
    >
      <p>{label}</p>
      <Button variant="outline" size="sm" disabled={pending} onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
