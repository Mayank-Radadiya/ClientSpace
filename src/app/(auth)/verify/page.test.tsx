import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import VerifyPage from "./page";

vi.mock("@/features/auth/components/verify/VerifyOtpForm", () => ({
  default: ({ email, type }: { email: string; type: string }) => (
    <p>
      {type} code for {email}
    </p>
  ),
}));

const email = "person@example.test";

it.each([
  { email: "malformed", type: "signup" },
  { email: [email, email], type: "signup" },
  { email, type: ["signup", "recovery"] },
  { email, type: "unknown" },
  { email },
  { type: "recovery" },
  { email, type: "signup", extra: "ignored" },
])(
  "rejects invalid or ambiguous verification requests (%j)",
  async (params) => {
    const html = renderToStaticMarkup(
      await VerifyPage({ searchParams: Promise.resolve(params) }),
    );
    expect(html).toContain("Invalid verification request");
    expect(html).toContain('href="/sign-up"');
    expect(html).toContain('href="/forgot-password"');
    expect(html).toContain('href="/login"');
    expect(html).not.toContain("code for");
  },
);

it.each(["signup", "recovery"])(
  "routes a valid %s verification",
  async (type) => {
    const html = renderToStaticMarkup(
      await VerifyPage({ searchParams: Promise.resolve({ email, type }) }),
    );
    expect(html).toContain(`${type} code for ${email}`);
  },
);
