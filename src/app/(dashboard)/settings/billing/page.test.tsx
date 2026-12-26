import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import Page from "./page";

const fixtures = vi.hoisted(() => ({
  retrieve: vi.fn(),
  organization: {
    id: "org-current",
    name: "Current agency",
    stripeAccountId: "acct_stored",
    stripeOnboardingComplete: true,
  },
}));

vi.mock("@/lib/trpc/init", () => ({
  createTRPCContext: async () => ({
    userId: "admin-current",
    orgId: "org-current",
    role: "admin",
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: async (run: (tx: object) => Promise<unknown>) =>
    run({
      select: () => ({
        from: () => ({
          where: () => ({
            for: async () => [{ id: "org-current", userId: "admin-current" }],
          }),
        }),
      }),
      query: {
        organizations: { findFirst: async () => fixtures.organization },
      },
    }),
}));
vi.mock("@/lib/stripe/server", () => ({
  stripe: { accounts: { retrieve: fixtures.retrieve } },
}));
vi.mock("@/trpc/client", () => ({
  trpc: {
    billing: {
      createPortalLink: { useMutation: () => ({ mutate: vi.fn() }) },
      createConnectLink: { useMutation: () => ({ mutate: vi.fn() }) },
    },
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: (path: string) => {
    throw new Error(`Unexpected redirect to ${path}`);
  },
}));

async function renderPage() {
  const errors: unknown[] = [];
  const stream = await renderToReadableStream(<Page />, {
    onError: (error) => {
      errors.push(error);
    },
  });
  await stream.allReady;
  const html = await new Response(stream).text();
  expect(errors).toEqual([]);
  return html;
}

beforeEach(() => {
  vi.resetAllMocks();
  fixtures.retrieve.mockResolvedValue({
    id: "acct_stored",
    metadata: { orgId: "org-current" },
    charges_enabled: false,
    payouts_enabled: false,
  });
});

it.each([
  {
    scenario: "missing metadata",
    account: {
      id: "acct_stored",
      charges_enabled: true,
      payouts_enabled: true,
    },
  },
  {
    scenario: "missing orgId",
    account: {
      id: "acct_stored",
      metadata: {},
      charges_enabled: true,
      payouts_enabled: true,
    },
  },
  {
    scenario: "foreign orgId",
    account: {
      id: "acct_stored",
      metadata: { orgId: "org-foreign" },
      charges_enabled: true,
      payouts_enabled: true,
    },
  },
  {
    scenario: "mismatched account ID",
    account: {
      id: "acct_foreign",
      metadata: { orgId: "org-current" },
      charges_enabled: true,
      payouts_enabled: true,
    },
  },
])("hides the account and active status for $scenario", async ({ account }) => {
  fixtures.retrieve.mockResolvedValue(account);
  const html = await renderPage();
  expect(html).not.toContain("acct_");
  expect(html).not.toContain("Live");
  expect(html).not.toContain("Payments active");
  expect(html).not.toContain("Payouts active");
  expect(html).not.toContain("Manage payouts");
  expect(html).toContain("Stripe status unavailable");
});

it.each([
  {
    charges: false,
    payouts: false,
    paymentLabel: "Payments pending",
    payoutLabel: "Payouts pending",
    live: false,
  },
  {
    charges: true,
    payouts: false,
    paymentLabel: "Payments active",
    payoutLabel: "Payouts pending",
    live: false,
  },
  {
    charges: false,
    payouts: true,
    paymentLabel: "Payments pending",
    payoutLabel: "Payouts active",
    live: false,
  },
  {
    charges: true,
    payouts: true,
    paymentLabel: "Payments active",
    payoutLabel: "Payouts active",
    live: true,
  },
])(
  "uses verified Stripe capabilities when charges=$charges and payouts=$payouts",
  async ({ charges, payouts, paymentLabel, payoutLabel, live }) => {
    fixtures.retrieve.mockResolvedValue({
      id: "acct_stored",
      metadata: { orgId: "org-current" },
      charges_enabled: charges,
      payouts_enabled: payouts,
    });
    const html = await renderPage();
    expect(fixtures.retrieve).toHaveBeenCalledWith("acct_stored");
    expect(html).toContain("acct_stored");
    expect(html).toContain(paymentLabel);
    expect(html).toContain(payoutLabel);
    expect(html.includes("Live")).toBe(live);
    expect(html).toContain("Manage payouts");
  },
);

it("does not expose account or provider error details when Stripe is unavailable", async () => {
  fixtures.retrieve.mockRejectedValue(
    new Error("private processor details for acct_stored"),
  );
  const html = await renderPage();
  expect(html).not.toContain("acct_");
  expect(html).not.toContain("private processor details");
  expect(html).not.toContain("Live");
  expect(html).not.toContain("Manage payouts");
});
