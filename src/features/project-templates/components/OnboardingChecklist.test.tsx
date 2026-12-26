import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { OnboardingChecklist } from "./OnboardingChecklist";

const { query, mutation } = vi.hoisted(() => ({
  query: vi.fn(),
  mutation: vi.fn(),
}));

vi.mock("@/lib/trpc/client", () => ({
  trpc: {
    useUtils: () => ({
      projectTemplates: { myChecklist: { invalidate: vi.fn() } },
    }),
    projectTemplates: {
      myChecklist: { useInfiniteQuery: query },
      completeChecklistItem: { useMutation: mutation },
    },
  },
}));

const item = {
  id: "step",
  projectId: "project",
  projectName: "Website launch",
  title: "Review the agreement",
  description: null,
  actionUrl: "/portal/documents",
  status: "pending",
  required: true,
  sortOrder: 0,
};

function render() {
  return renderToStaticMarkup(
    <OnboardingChecklist
      view={{ orgId: "org-fixture", userId: "user-fixture" }}
    />,
  );
}

beforeEach(() => {
  query.mockReset();
  mutation.mockReturnValue({ isPending: false });
});

it("announces loading until the checklist is available", () => {
  query.mockReturnValue({ isPending: true });
  expect(render()).toContain("Loading checklist");
});

it("gives clients a way to contact the team when there is no checklist", () => {
  query.mockReturnValue({ data: { pages: [{ items: [] }] } });
  expect(render()).toContain("No onboarding steps yet");
  expect(render()).toContain('href="/portal/messages"');
});

it("shows a retry control when the checklist request fails", () => {
  query.mockReturnValue({ isError: true });
  expect(render()).toContain("Could not load your checklist");
  expect(render()).toContain("Try again</button>");
});

it("renders safe action links, progress, and a completion button for pending items", () => {
  query.mockReturnValue({
    data: {
      pages: [{ items: [item], requiredTotal: 2, requiredCompleted: 1 }],
    },
  });
  const html = render();
  expect(html).toContain("1 of 2 required steps complete");
  expect(html).toContain('href="/portal/documents"');
  expect(html).toContain("Mark complete</button>");
});

it("hides unsafe stored action URLs and completion controls for completed items", () => {
  query.mockReturnValue({
    data: {
      pages: [
        {
          items: [
            { ...item, actionUrl: "/portal/../settings", status: "completed" },
          ],
          requiredTotal: 1,
          requiredCompleted: 1,
        },
      ],
    },
  });
  const html = render();
  expect(html).not.toContain("href=");
  expect(html).not.toContain("Mark complete");
  expect(html).toContain("All required steps complete");
});

it("reports a failed completion and leaves the pending step available to retry", () => {
  query.mockReturnValue({
    data: {
      pages: [{ items: [item], requiredTotal: 1, requiredCompleted: 0 }],
    },
  });
  mutation.mockReturnValue({
    isError: true,
    variables: { id: item.id },
    error: {
      message: "Changes are temporarily unavailable. Try again in a moment.",
    },
  });
  const html = render();
  expect(html).toContain('role="alert"');
  expect(html).toContain("Changes are temporarily unavailable.");
  expect(html).toContain("Mark complete</button>");
});
