import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DashboardPageClient } from "./DashboardPageClient";

const { useStatsQuery, captureRetry } = vi.hoisted(() => ({
  useStatsQuery: vi.fn(),
  captureRetry: vi.fn<(onRetry: () => void) => void>(),
}));

vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    analytics: {
      getDashboardStats: { useQuery: useStatsQuery },
      getRevenueChart: { useQuery: () => ({ data: [] }) },
    },
    dashboard: { getRecentProjects: { useQuery: () => ({ data: [] }) } },
    activity: { getActivityLogs: { useQuery: () => ({ data: { logs: [] } }) } },
    projects: { getHealthSummaries: { useQuery: () => ({ data: [] }) } },
  },
}));

vi.mock("@/components/global/QueryError", async (importOriginal) => {
  const { QueryError } =
    await importOriginal<typeof import("@/components/global/QueryError")>();

  return {
    QueryError: (props: Parameters<typeof QueryError>[0]) => {
      captureRetry(props.onRetry);
      return <QueryError {...props} />;
    },
  };
});

it("retries failed dashboard metrics and renders the recovered values", async () => {
  const recoveredStats = {
    revenueTotalCents: 123_456,
    outstandingCents: 0,
    activeProjects: 3,
    activeClients: 2,
  };
  const failed = { isError: true, isFetching: false };
  const request = Promise.resolve(recoveredStats);
  const refetch = vi.fn(async () => {
    useStatsQuery.mockReturnValue({ ...failed, isFetching: true, refetch });
    const data = await request;
    useStatsQuery.mockReturnValue({
      data,
      isError: false,
      isFetching: false,
      refetch,
    });
  });

  useStatsQuery.mockReturnValue({ ...failed, refetch });
  const render = () =>
    renderToStaticMarkup(<DashboardPageClient userName="Test" />);

  expect(render()).toContain("Unable to load dashboard metrics.");
  expect(render()).toContain("Try again");
  const retry = captureRetry.mock.lastCall?.[0];
  expect(retry).toBeTypeOf("function");
  retry?.();
  expect(refetch).toHaveBeenCalledOnce();
  expect(render()).toMatch(/<button[^>]*disabled[^>]*>Retrying…<\/button>/);

  await request;
  const recovered = render();
  expect(recovered).toContain("1,234.56");
  expect(recovered).toContain("Draft and sent invoice amount");
  expect(recovered).not.toContain("Unable to load dashboard metrics.");
});
