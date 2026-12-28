import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CreateOrganizationForm } from "./CreateOrgForm";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: vi.fn(),
}));
vi.mock("../server/actions", () => ({ createOrganizationAction: vi.fn() }));

it("describes the workspace type choice as a saved selection", () => {
  vi.mocked(useState).mockImplementation(
    (initial?: unknown): [unknown, (value: unknown) => void] => [
      initial === 0 ? 2 : initial,
      vi.fn(),
    ],
  );
  const html = renderToStaticMarkup(<CreateOrganizationForm />);
  expect(html).toContain("We’ll save your choice as your workspace type.");
  expect(html).toContain("Freelancer");
  expect(html).toContain("Agency / team");
  expect(html).not.toMatch(/tailor|personaliz/i);
});
