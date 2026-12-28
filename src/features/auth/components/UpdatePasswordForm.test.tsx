import { useActionState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { updatePasswordAction } from "../server/actions";
import { UpdatePasswordForm } from "./UpdatePasswordForm";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: vi.fn(),
}));
vi.mock("../server/actions", () => ({ updatePasswordAction: vi.fn() }));

it.each([false, true])(
  "renders the update-password submit control with pending=%s",
  (pending) => {
    vi.mocked(useActionState).mockReturnValue([{}, vi.fn(), pending]);

    const html = renderToStaticMarkup(<UpdatePasswordForm />);
    const submit = html.match(/<button\b[^>]*type="submit"[^>]*>/)?.[0];

    expect(useActionState).toHaveBeenCalledWith(updatePasswordAction, {});
    expect(html).toContain(`aria-busy="${pending}"`);
    expect(submit).toBeDefined();
    if (pending) {
      expect(submit).toContain('disabled=""');
      expect(html).toContain("Updating password...");
    } else {
      expect(submit).not.toContain('disabled=""');
      expect(html).toContain(">Update password</button>");
    }
  },
);

it("identifies both password fields as new passwords", () => {
  vi.mocked(useActionState).mockReturnValue([{}, vi.fn(), false]);

  const html = renderToStaticMarkup(<UpdatePasswordForm />);
  expect(html.match(/autocomplete="new-password"/gi)).toHaveLength(2);
});

it("announces a successful password update and lets the user continue", () => {
  vi.mocked(useActionState).mockReturnValue([
    { success: true },
    vi.fn(),
    false,
  ]);

  const html = renderToStaticMarkup(<UpdatePasswordForm />);
  expect(html).toContain('role="status"');
  expect(html).toContain("Password updated successfully!");
  expect(html).toContain('href="/dashboard"');
  expect(html).not.toContain('type="submit"');
});
