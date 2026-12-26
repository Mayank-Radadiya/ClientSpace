// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LifecycleRail, type LifecycleRailProps } from "./lifecycle-rail";

const cases = [
  [{ kind: "invoice", status: "draft" }, "Draft", "Draft, Sent, Paid"],
  [{ kind: "invoice", status: "sent" }, "Sent", "Draft, Sent, Paid"],
  [{ kind: "invoice", status: "paid" }, "Paid", "Draft, Sent, Paid"],
  [
    { kind: "invoice", status: "overdue" },
    "Overdue",
    "Draft, Sent, Overdue, Paid",
  ],
  [
    { kind: "contract", status: "draft" },
    "Draft",
    "Draft, Sent, Viewed, Signed",
  ],
  [{ kind: "contract", status: "sent" }, "Sent", "Draft, Sent, Viewed, Signed"],
  [
    { kind: "contract", status: "viewed" },
    "Viewed",
    "Draft, Sent, Viewed, Signed",
  ],
  [
    { kind: "contract", status: "signed" },
    "Signed",
    "Draft, Sent, Viewed, Signed",
  ],
  [
    { kind: "contract", status: "declined" },
    "Declined",
    "Draft, Sent, Declined",
  ],
  [{ kind: "contract", status: "expired" }, "Expired", "Draft, Sent, Expired"],
  [
    { kind: "file", status: "pending_review" },
    "Pending review",
    "Pending review, Approved or changes requested",
  ],
  [
    { kind: "file", status: "approved" },
    "Approved",
    "Pending review, Approved",
  ],
  [
    { kind: "file", status: "changes_requested" },
    "Changes requested",
    "Pending review, Changes requested",
  ],
] as const satisfies readonly (readonly [LifecycleRailProps, string, string])[];

function renderRail(props: LifecycleRailProps) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<LifecycleRail {...props} />);
  return container;
}

it.each(cases)(
  "renders the %j path with one current step",
  (props, label, path) => {
    const container = renderRail(props);
    const rail = container.querySelector('ol[role="list"]');
    expect(rail?.getAttribute("aria-label")?.toLowerCase() ?? "").toContain(
      props.kind,
    );

    const steps = rail?.querySelectorAll('li[aria-current="step"]');
    expect(steps).toHaveLength(1);
    expect(steps?.[0]?.querySelector("[data-step-label]")?.textContent).toBe(
      label,
    );
    expect(
      Array.from(
        rail?.querySelectorAll("li [data-step-label]") ?? [],
        (step) => step.textContent,
      ).join(", "),
    ).toBe(path);
  },
);

it("uses danger ink to distinguish an overdue invoice", () => {
  const current = renderRail({
    kind: "invoice",
    status: "overdue",
  }).querySelector('[aria-current="step"]');
  expect(current?.classList.contains("text-danger")).toBe(true);
});

it("keeps compact step labels available to assistive tech without adding tab stops", () => {
  const rail = renderRail({
    kind: "contract",
    status: "viewed",
    variant: "compact",
  });
  const current = rail.querySelector('[aria-current="step"] [data-step-label]');
  expect(current?.classList.contains("sr-only")).toBe(false);
  expect(rail.querySelectorAll("[data-step-label].sr-only")).toHaveLength(3);
  expect(rail.querySelector("[tabindex], button, a")).toBeNull();
});
