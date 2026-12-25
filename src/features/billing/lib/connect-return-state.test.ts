import { describe, expect, it } from "vitest";
import { getConnectReturnState } from "./connect-return-state";

const readyAccount = {
  connected: true,
  chargesEnabled: true,
  payoutsEnabled: true,
  accountId: "acct_fixture",
};

describe("Stripe Connect return status", () => {
  it("keeps an expired link and an active check from showing cached success", () => {
    expect(
      getConnectReturnState({
        refresh: true,
        checking: false,
        account: readyAccount,
      }),
    ).toBe("expired");
    expect(
      getConnectReturnState({
        refresh: false,
        checking: true,
        account: readyAccount,
      }),
    ).toBe("checking");
  });

  it("reports ready only when both charges and payouts are enabled", () => {
    expect(
      getConnectReturnState({
        refresh: false,
        checking: false,
        account: readyAccount,
      }),
    ).toBe("ready");
    expect(
      getConnectReturnState({
        refresh: false,
        checking: false,
        account: { ...readyAccount, payoutsEnabled: false },
      }),
    ).toBe("pending");
    expect(
      getConnectReturnState({
        refresh: false,
        checking: false,
        account: { ...readyAccount, chargesEnabled: false },
      }),
    ).toBe("pending");
  });

  it("leaves setup unconfirmed when the status is absent or disconnected", () => {
    expect(getConnectReturnState({ refresh: false, checking: false })).toBe(
      "unconfirmed",
    );
    expect(
      getConnectReturnState({
        refresh: false,
        checking: false,
        account: { ...readyAccount, connected: false },
      }),
    ).toBe("unconfirmed");
  });
});
