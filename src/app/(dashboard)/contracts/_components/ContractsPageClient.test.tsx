import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import ContractsPage from "../page";
import ContractDetailPage from "../[contractId]/page";

const role = vi.hoisted(() => vi.fn());
vi.mock("@/lib/trpc/init", () => ({
  createTRPCContext: async () => ({
    role: role(),
    availableOrgs: [{ orgId: "other-workspace", role: "owner" }],
    orgId: "active-workspace",
  }),
}));
vi.mock("@/trpc/client", () => ({
  trpc: { contracts: { list: { useQuery: () => ({ data: [] }) } } },
}));
vi.mock("@/features/contracts/components/NewContractModal", () => ({
  NewContractModal: () => <div data-testid="contract-creation-dialog" />,
}));

it.each([
  ["owner", true],
  ["admin", true],
  ["member", false],
] as const)(
  "uses the active %s role for both contracts routes",
  async (workspaceRole, canManage) => {
    role.mockReturnValue(workspaceRole);
    const list = renderToStaticMarkup(await ContractsPage());
    expect(list.includes("New contract")).toBe(canManage);
    expect(list.includes("contract-creation-dialog")).toBe(canManage);
    const detail = await ContractDetailPage({
      params: Promise.resolve({ contractId: "contract" }),
    });
    expect(detail.props.canManageContracts).toBe(canManage);
  },
);
