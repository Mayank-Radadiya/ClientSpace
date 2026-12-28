// @vitest-environment jsdom

import { act, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ClientsPageClient } from "@/features/clients/components/ClientsPageClient";
import { ProjectList } from "@/features/projects/components/ProjectList";

vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (listener) => {
          window.addEventListener("popstate", listener);
          return () => window.removeEventListener("popstate", listener);
        },
        () => window.location.search,
      ),
    ),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/trpc/client", () => {
  const mutation = { useMutation: () => ({}) };
  return {
    trpc: {
      useUtils: () => ({}),
      clients: {
        getBootstrap: { useQuery: () => ({ data: undefined }) },
        archiveClient: mutation,
        unarchiveClient: mutation,
        getClientProjects: { useQuery: () => ({}) },
        getClientInvoices: { useQuery: () => ({}) },
        getClientActivity: { useQuery: () => ({}) },
      },
      project: {
        getBootstrap: { useQuery: () => ({ data: { clients: [] } }) },
        getAll: { useInfiniteQuery: () => ({ data: undefined }) },
      },
    },
  };
});

vi.mock("@/features/clients/components/AddClientModal", () => ({
  AddClientModal: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open && <button onClick={onClose}>Close Add client</button>,
}));
vi.mock("@/features/clients/components/ClientDetailSheet", () => ({
  ClientDetailSheet: () => null,
}));
vi.mock("@/features/clients/components/EditClientModal", () => ({
  EditClientModal: () => null,
}));
vi.mock("@/features/clients/components/DeleteClientModal", () => ({
  DeleteClientModal: () => null,
}));
vi.mock(
  "@/features/projects/components/createProject/CreateProjectDialog",
  () => ({
    CreateProjectDialog: ({
      open,
      onOpenChange,
    }: {
      open: boolean;
      onOpenChange: (value: boolean) => void;
    }) =>
      open && (
        <button onClick={() => onOpenChange(false)}>Close New project</button>
      ),
  }),
);

it.each([
  [
    "clients",
    "Add client",
    (eligible: boolean) => (
      <ClientsPageClient role={eligible ? "owner" : "member"} />
    ),
  ],
  [
    "projects",
    "New project",
    (eligible: boolean) => (
      <ProjectList userRole={eligible ? "member" : "client"} />
    ),
  ],
] as const)(
  "opens the %s create dialog on the URL and clears it on close for eligible roles",
  async (path, label, render) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    try {
      const close = () =>
        Array.from(container.querySelectorAll("button")).find(
          (button) => button.textContent === `Close ${label}`,
        );
      history.replaceState(null, "", `/${path}?new=1&filter=active#list`);
      await act(() => root.render(render(false)));
      expect(close()).toBeUndefined();
      await act(() => root.render(render(true)));
      expect(close()).not.toBeUndefined();
      await act(() => {
        close()?.click();
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(location.search + location.hash).toBe("?filter=active#list");
      await act(() => root.render(render(true)));
      expect(close()).toBeUndefined();
    } finally {
      await act(() => root.unmount());
      container.remove();
      history.replaceState(null, "", "/");
      vi.unstubAllGlobals();
    }
  },
);
