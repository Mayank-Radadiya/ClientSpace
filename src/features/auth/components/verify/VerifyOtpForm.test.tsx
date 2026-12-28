import { useActionState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { resendOtpAction, verifyOtpAction } from "../../server/actions";
import VerifyOtpForm from "./VerifyOtpForm";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: vi.fn(),
}));
vi.mock("../../server/actions", () => ({
  resendOtpAction: vi.fn(),
  verifyOtpAction: vi.fn(),
}));

it("announces email and type validation errors for both verification and resend", () => {
  vi.mocked(useActionState).mockImplementation((action) => [
    action === verifyOtpAction
      ? {
          fieldErrors: {
            email: ["Verify email invalid"],
            type: ["Verify mode invalid"],
            token: ["Verify code invalid"],
          },
        }
      : {
          fieldErrors: {
            email: ["Resend email invalid"],
            type: ["Resend mode invalid"],
          },
        },
    vi.fn(),
    false,
  ]);

  const html = renderToStaticMarkup(
    <VerifyOtpForm email="person@example.test" type="signup" />,
  );
  const [verify, resend] = html.split("</form>");
  expect(useActionState).toHaveBeenCalledWith(resendOtpAction, {});
  expect(verify).toContain("Verify email invalid");
  expect(verify).toContain("Verify mode invalid");
  expect(verify).toContain("Verify code invalid");
  expect(verify).toContain('aria-describedby="verification-error"');
  expect(resend).toContain("Resend email invalid");
  expect(resend).toContain("Resend mode invalid");
  expect(resend).toContain('role="alert"');
});
