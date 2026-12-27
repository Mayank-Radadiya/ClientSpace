import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { NeedsAttention } from "./NeedsAttention";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const emptyPreview = { items: [], hasMore: false };
const empty = {
  files: emptyPreview,
  contracts: emptyPreview,
  invoices: { ...emptyPreview, totals: [] },
  messages: { ...emptyPreview, unreadCount: 0 },
  checklist: emptyPreview,
};

it("shows all caught up when every category loaded with no items", () => {
  const html = renderToStaticMarkup(<NeedsAttention data={empty} />);
  expect(html).toContain("All caught up");
  expect(html).not.toContain("Try again");
});

it("shows the failed category and a retry alongside loaded actions", () => {
  const html = renderToStaticMarkup(
    <NeedsAttention
      data={{
        ...empty,
        files: null,
        messages: {
          hasMore: false,
          unreadCount: 1,
          items: [{ id: "conversation", subject: "Kickoff", unreadCount: 1 }],
        },
      }}
    />,
  );
  expect(html).toContain("Couldn’t load file approvals");
  expect(html).toContain("Try again");
  expect(html).toContain('href="/portal/messages?thread=conversation"');
  expect(html).toMatch(/data-slot="badge"[^>]*>Unread<\/span>/);
  expect(html).not.toContain("All caught up");
});

it("offers a retry when one category fails and the rest are empty", () => {
  const html = renderToStaticMarkup(
    <NeedsAttention data={{ ...empty, files: null }} />,
  );
  expect(html).toContain("Couldn’t load file approvals");
  expect(html).toContain("Try again");
  expect(html).not.toContain("All caught up");
});
