// @vitest-environment jsdom

import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { InvitationWithDetails } from "../server/queries";
import { AcceptInviteForm } from "./AcceptInviteForm";

const fixtures = vi.hoisted(() => ({
  reducedMotion: false,
  signUp: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => fixtures.reducedMotion,
}));
vi.mock("../server/actions", () => ({
  acceptInviteSignUpAction: fixtures.signUp,
  acceptInviteSignInAction: fixtures.signIn,
}));

const email = "client@example.test";
const invitation: InvitationWithDetails = {
  id: "invite",
  email,
  clientId: "client",
  orgId: "org",
  status: "pending",
  expiresAt: new Date("2030-01-01"),
  acceptedAt: null,
  organization: { id: "org", name: "Studio", slug: "studio" },
  client: {
    id: "client",
    companyName: "Client Co",
    contactName: "Alex",
    email,
  },
};
const formElement = (
  <AcceptInviteForm invitation={invitation} token="test-token" />
);

beforeEach(() => {
  fixtures.reducedMotion = false;
  fixtures.signUp.mockReset();
  fixtures.signIn.mockReset();
});

it.each([true, false])(
  "hydrates the same invite markup with reduced motion %s",
  async (reducedMotion) => {
    const host = document.createElement("div");
    const serverHTML = renderToString(formElement);
    host.innerHTML = serverHTML;
    fixtures.reducedMotion = reducedMotion;
    expect(renderToString(formElement)).toBe(serverHTML);

    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const onRecoverableError = vi.fn();
    let root!: ReturnType<typeof hydrateRoot>;
    try {
      await act(() => {
        root = hydrateRoot(host, formElement, { onRecoverableError });
      });
      expect(consoleError).not.toHaveBeenCalled();
      expect(onRecoverableError).not.toHaveBeenCalled();
    } finally {
      await act(() => root.unmount());
      consoleError.mockRestore();
      vi.unstubAllGlobals();
    }
  },
);

it("labels both tabs, sets autocomplete and connects errors to the matching input", async () => {
  fixtures.signUp.mockResolvedValue({
    fieldErrors: {
      email: ["Invalid invitation email"],
      name: ["Invalid name"],
      password: ["Weak password"],
      confirmPassword: ["Passwords differ"],
    },
  });
  fixtures.signIn.mockResolvedValue({
    fieldErrors: { password: ["Password missing"] },
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  function field(label: string, hint: string, error: string) {
    const element = Array.from(host.querySelectorAll("label")).find(
      (item) => item.textContent === label,
    );
    expect(element?.control).toBeInstanceOf(HTMLInputElement);
    const input = element!.control!;
    expect(input.getAttribute("autocomplete")).toBe(hint);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const feedback = input
      .getAttribute("aria-describedby")
      ?.split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(feedback).toContain(error);
  }

  async function submit() {
    await act(() => {
      host
        .querySelector("form")!
        .dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });
  }

  try {
    await act(() => root.render(formElement));
    expect(host.querySelector('label[for="signup-email"]')?.textContent).toBe(
      "Email address",
    );
    await submit();
    field("Email address", "email", "Invalid invitation email");
    field("Full name", "name", "Invalid name");
    field("Password", "new-password", "Weak password");
    field("Confirm password", "new-password", "Passwords differ");
    await act(() =>
      host
        .querySelector<HTMLButtonElement>('[role="tab"]:nth-child(2)')!
        .click(),
    );
    const readOnlyEmail =
      host.querySelector<HTMLInputElement>("#signin-email")!;
    expect(readOnlyEmail.readOnly).toBe(true);
    expect(readOnlyEmail.getAttribute("autocomplete")).toBe("username");
    await submit();
    field("Password", "current-password", "Password missing");
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
