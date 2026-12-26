"use client";

import { useDeferredValue, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc/client";
import { instantiateInput, type WorkspaceView } from "../schemas";

export function InstantiateTemplate({
  template,
  view,
  saving,
  requestError,
  onCreate,
  onCancel,
}: {
  template: { id: string; name: string };
  view: WorkspaceView;
  saving: boolean;
  requestError?: string;
  onCreate: (input: {
    templateId: string;
    clientId: string;
    name: string;
    deadline: string;
  }) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [clientSearch, setClientSearch] = useState("");
  const [clientId, setClientId] = useState("");
  const [projectName, setProjectName] = useState(template.name);
  const [deadline, setDeadline] = useState("");
  const dispatching = useRef(false);
  const [invalid, setInvalid] = useState<string>();
  const search = useDeferredValue(clientSearch.trim());
  const clients = trpc.projectTemplates.listClients.useInfiniteQuery(
    { search, view },
    {
      getNextPageParam: (page) => page.nextCursor,
      staleTime: 0,
      refetchOnMount: true,
    },
  );
  const options = clients.data?.pages.flatMap((page) => page.items) ?? [];
  const selected = options.some((client) => client.id === clientId)
    ? clientId
    : "";
  const busy = saving || clients.isPending || search !== clientSearch.trim();

  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || dispatching.current) return;
        const input = {
          templateId: template.id,
          clientId: selected,
          name: projectName,
          deadline,
        };
        const validation = instantiateInput.safeParse(input);
        if (!validation.success) {
          setInvalid("Choose a client and enter a project name and deadline.");
          return;
        }
        setInvalid(undefined);
        dispatching.current = true;
        try {
          await onCreate(input);
        } catch {
          // The mutation renders the error next to the form controls.
        } finally {
          dispatching.current = false;
        }
      }}
    >
      <label className="grid gap-1.5 text-sm font-medium">
        Project name
        <Input
          required
          maxLength={120}
          value={projectName}
          onChange={(event) => setProjectName(event.target.value)}
        />
      </label>
      <div className="grid gap-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Find a client
          <Input
            type="search"
            maxLength={120}
            value={clientSearch}
            onChange={(event) => {
              setClientSearch(event.target.value);
              setClientId("");
            }}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Client
          <select
            required
            disabled={busy || !options.length}
            value={selected}
            onChange={(event) => setClientId(event.target.value)}
            className="border-input bg-background focus-visible:ring-ring h-9 w-full rounded-md border px-2 text-sm focus-visible:ring-2 disabled:opacity-60"
          >
            <option value="">
              {clients.isPending
                ? "Loading clients…"
                : options.length
                  ? "Select an active client"
                  : "No matching clients"}
            </option>
            {options.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        {clients.isError && (
          <p role="alert" className="text-destructive text-sm">
            Could not load clients.
          </p>
        )}
        {clients.isError && !options.length && (
          <Button
            className="justify-self-start"
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void clients.refetch()}
          >
            Try again
          </Button>
        )}
        {clients.hasNextPage && (
          <Button
            className="justify-self-start"
            type="button"
            size="sm"
            variant="outline"
            disabled={clients.isFetching}
            onClick={() => void clients.fetchNextPage()}
          >
            {clients.isFetchNextPageError
              ? "Retry loading clients"
              : "Load more clients"}
          </Button>
        )}
      </div>
      <label className="grid gap-1.5 text-sm font-medium">
        Deadline
        <Input
          type="date"
          required
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
        />
      </label>
      {(invalid || requestError) && (
        <p role="alert" className="text-destructive text-sm">
          {invalid ?? requestError}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="bg-foreground text-background hover:bg-foreground/90"
          disabled={busy || !selected}
        >
          {saving ? "Creating project…" : "Create project"}
        </Button>
      </div>
    </form>
  );
}
