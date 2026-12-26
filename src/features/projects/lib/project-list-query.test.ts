import { InfiniteQueryObserver, QueryObserver } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { getQueryClient } from "@/lib/trpc/query-client";
import { projectListRefetchOptions } from "./project-list-query";

it("refetches both inactive project queries on remount after a detail deletion", async () => {
  const client = getQueryClient();
  const bootstrapKey = ["project", "getBootstrap"];
  const listKey = ["project", "getAll"];
  const oldPage = { projects: [{ id: "deleted" }] };
  const newPage = { projects: [] };
  client.setQueryData(bootstrapKey, {
    firstPage: oldPage,
    counts: { total: 1 },
  });
  client.setQueryData(listKey, { pages: [oldPage], pageParams: [undefined] });

  await Promise.all([
    client.invalidateQueries({ queryKey: bootstrapKey }),
    client.invalidateQueries({ queryKey: listKey }),
  ]);
  const bootstrap = new QueryObserver(client, {
    ...projectListRefetchOptions,
    queryKey: bootstrapKey,
    queryFn: async () => ({ firstPage: newPage, counts: { total: 0 } }),
  });
  const list = new InfiniteQueryObserver(client, {
    ...projectListRefetchOptions,
    queryKey: listKey,
    queryFn: async () => newPage,
    initialPageParam: undefined,
    getNextPageParam: () => undefined,
  });
  const stopBootstrap = bootstrap.subscribe(() => {});
  const stopList = list.subscribe(() => {});
  try {
    await vi.waitFor(() => {
      expect(bootstrap.getCurrentResult().data).toEqual({
        firstPage: newPage,
        counts: { total: 0 },
      });
      expect(list.getCurrentResult().data?.pages).toEqual([newPage]);
    });
  } finally {
    stopBootstrap();
    stopList();
    client.clear();
  }
});
