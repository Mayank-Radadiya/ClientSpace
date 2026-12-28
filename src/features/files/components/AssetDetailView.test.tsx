// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AssetDetailView } from "./AssetDetailView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

vi.mock("next/dynamic", () => ({
  default:
    () =>
    ({ url }: { url: string }) => <div data-pdf-source={url} />,
}));

vi.mock("@/trpc/client", () => ({
  trpc: {
    file: {
      getVersionHistory: { useQuery: () => ({ data: [] }) },
    },
  },
}));

it.each([
  ["pending_review", "Pending review"],
  ["approved", "Approved"],
  ["changes_requested", "Changes requested"],
] as const)(
  "shows the file review lifecycle at %s",
  (approvalStatus, label) => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <AssetDetailView
        projectId="project"
        assetId="asset"
        assetName="Proposal.pdf"
        approvalStatus={approvalStatus}
        mimeType="application/pdf"
        updatedAt="2026-01-01T00:00:00Z"
        currentUserId="owner"
        currentUserRole="owner"
      />,
    );
    expect(
      container.querySelector('[aria-label="File preview"]')?.textContent,
    ).toContain("Preview unavailable");
    expect(
      container.querySelector(
        '[aria-label="File review lifecycle"] [aria-current="step"]',
      )?.textContent,
    ).toContain(label);
  },
);

it.each([
  ["application/pdf", "[data-pdf-source]", "data-pdf-source"],
  ["image/png", "img", "src"],
])("renders the authorized preview for %s", (mimeType, element, attribute) => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <AssetDetailView
      projectId="project"
      assetId="asset"
      assetName="Proposal"
      approvalStatus="pending_review"
      mimeType={mimeType}
      updatedAt="2026-01-01T00:00:00Z"
      currentUserId="owner"
      currentUserRole="owner"
      previewUrl="https://storage.example.test/signed"
    />,
  );
  expect(
    container
      .querySelector(`[aria-label="File preview"] ${element}`)
      ?.getAttribute(attribute),
  ).toBe("https://storage.example.test/signed");
});
