// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortalAssetList, type PortalAssetListProps } from "./PortalAssetList";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  bulk: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => <p>Review canvas</p> }));
vi.mock("../server/actions", () => ({ updateAssetStatusAction: mocks.update }));
vi.mock("@/trpc/client", () => ({
  trpc: {
    portal: {
      bulkApproveForProject: {
        useMutation: () => ({ mutateAsync: mocks.bulk, isPending: false }),
      },
    },
  },
}));
vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const asset: PortalAssetListProps["assets"][number] = {
  id: "file",
  orgId: "org",
  name: "Proposal",
  type: "image/png",
  approvalStatus: "pending_review",
  signedUrl: "https://storage.example.test/signed",
  openAnnotationsCount: 0,
  hasAnnotations: false,
  initialAnnotations: [],
};

let container: HTMLDivElement;
let root: Root;

async function render(assets: PortalAssetListProps["assets"]) {
  await act(() =>
    root.render(
      <PortalAssetList
        assets={assets}
        projectId="project"
        currentUserId="client"
        currentUserName="Client"
        currentUserRole="client"
      />,
    ),
  );
}

function button(label: string, scope: ParentNode = container) {
  return Array.from(scope.querySelectorAll("button")).find(
    (el) => el.textContent?.trim() === label,
  )!;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  mocks.update.mockReset();
  mocks.bulk.mockReset();
  mocks.refresh.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps approval visible after failure and removes it after confirmed retry", async () => {
  mocks.update
    .mockResolvedValueOnce({ error: "Try again" })
    .mockResolvedValueOnce({ success: true });
  await render([asset]);
  await act(() => button("Approve").click());
  expect(button("Approve").closest("[inert]")).toBeNull();
  expect(button("Approve").disabled).toBe(false);
  await act(() => button("Approve").click());
  expect(mocks.update).toHaveBeenCalledTimes(2);
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
  expect(button("Approve")).toBeUndefined();
});

it("opens review as a named modal and restores focus after Escape", async () => {
  await render([asset]);
  const trigger = button("Review & annotate");
  trigger.focus();
  await act(() => trigger.click());
  const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(dialog.querySelector("h2")?.textContent).toBe("Proposal");
  expect(dialog.contains(document.activeElement)).toBe(true);
  await act(() =>
    (document.activeElement ?? dialog).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 40)));
  expect(document.activeElement).toBe(trigger);
});

it("confirms bulk approval with one click path, updates returned IDs and reopens new review", async () => {
  mocks.bulk.mockResolvedValue({ approvedIds: [asset.id], approvedCount: 1 });
  await render([asset]);
  await act(() => button("Approve all").click());
  expect(mocks.bulk).not.toHaveBeenCalled();
  const dialog = document.body.querySelector('[role="dialog"]')!;
  await act(() => button("Approve files", dialog).click());
  expect(mocks.bulk).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("1 file approved");
  await render([{ ...asset, currentVersion: { versionNumber: 2 } }]);
  expect(button("Approve")).toBeDefined();
});

it("offers file fallback instead of opening an unsupported review canvas", async () => {
  await render([{ ...asset, type: "application/zip" }]);
  expect(button("Review & annotate")).toBeUndefined();
  expect(container.textContent).toContain(
    "Preview unavailable for this file type",
  );
});
