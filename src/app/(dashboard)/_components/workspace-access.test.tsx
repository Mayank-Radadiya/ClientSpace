import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import Reports from "../reports/page";
import Billing from "../settings/billing/page";
import Branding from "../settings/branding/page";
import Domain from "../settings/domain/page";

const fixtures = vi.hoisted(() => ({
  context: vi.fn(),
  withRLS: vi.fn(),
  connectStatus: vi.fn(),
}));

vi.mock("@/lib/trpc/init", () => ({ createTRPCContext: fixtures.context }));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: fixtures.context }));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS: fixtures.withRLS }));
vi.mock("@/features/billing/server/connect-status", () => ({
  getVerifiedConnectStatus: fixtures.connectStatus,
}));
vi.mock("@/features/organizations/components/CustomDomainSettings", () => ({
  CustomDomainSettings: () => <button>Save domain</button>,
}));
vi.mock("@/features/billing/components/ConnectStripeCard", () => ({
  ConnectStripeCard: () => <button>Connect Stripe</button>,
}));
vi.mock("@/features/billing/components/BillingStatusCard", () => ({
  BillingStatusCard: () => null,
}));
vi.mock("@/features/settings/components/BrandingSettings", () => ({
  BrandingSettings: () => <button>Save branding</button>,
}));
vi.mock("@/features/reports/components/ReportsPageClient", () => ({
  ReportsPageClient: () => <h1>Workspace reports</h1>,
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`Unexpected redirect to ${path}`);
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  fixtures.withRLS.mockImplementation(async (_scope, work) =>
    work({
      select: () => ({ from: () => ({ where: async () => [] }) }),
      query: {
        organizations: {
          findFirst: async () => ({ name: "Workspace", plan: "starter" }),
        },
        invoices: { findMany: async () => [] },
      },
    }),
  );
  fixtures.connectStatus.mockResolvedValue({ connected: false });
});

async function renderPages() {
  const stream = await renderToReadableStream(
    <>
      <Reports />
      <Billing />
      <Branding />
      <Domain />
    </>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

it.each(["owner", "admin"])(
  "allows direct management routes for %s",
  async (role) => {
    fixtures.context.mockResolvedValue({
      userId: "person",
      orgId: "workspace",
      role,
    });

    const html = await renderPages();
    expect(html).toContain("Workspace reports");
    expect(html).toContain("Connect Stripe</button>");
    expect(html).toContain("Save branding</button>");
    expect(html).toContain("Save domain</button>");
  },
);

it("shows an access-denied state on direct member visits before fetching management data", async () => {
  fixtures.context.mockResolvedValue({
    userId: "person",
    orgId: "workspace",
    role: "member",
  });

  const html = await renderPages();
  expect(html.match(/>Access denied</g)).toHaveLength(4);
  for (const action of [
    "view reports",
    "manage billing",
    "manage branding",
    "manage custom domains",
  ]) {
    expect(html).toContain(action);
  }
  expect(fixtures.withRLS).not.toHaveBeenCalled();
  expect(fixtures.connectStatus).not.toHaveBeenCalled();
});
