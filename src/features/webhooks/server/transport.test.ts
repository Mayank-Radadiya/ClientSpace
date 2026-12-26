import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolve4: vi.fn(),
  resolve6: vi.fn(),
  request: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4 = mocks.resolve4;
    resolve6 = mocks.resolve6;
    cancel = mocks.cancel;
  },
}));
vi.mock("node:https", () => ({ request: mocks.request }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.resolve4.mockResolvedValue(["8.8.8.8"]);
  mocks.resolve6.mockResolvedValue(["2606:4700::1111"]);
});

describe("outbound transport", () => {
  it.each([
    "http://example.com",
    "https://user:password@example.com",
    "https://example.com:8443",
    "https://localhost",
    "https://webhook.local.",
    "https://webhook.internal.",
    "https://127.0.0.1",
    "https://10.0.0.1",
    "https://172.16.1.1",
    "https://192.168.1.1",
    "https://169.254.169.254",
    "https://0.0.0.1",
    "https://100.64.0.1",
    "https://224.0.0.1",
    "https://240.0.0.1",
    "https://[::ffff:127.0.0.1]",
    "https://[::ffff:169.254.169.254]",
    "https://[::1]",
    "https://[::]",
    "https://[fc00::1]",
    "https://[fe80::1]",
    "https://[ff02::1]",
    "https://[2001:db8::1]",
  ])(
    "rejects unsafe destinations %s without networking",
    async (destination) => {
      const { parseOutboundUrl } = await import("./transport");
      expect(parseOutboundUrl(destination)).toBeNull();
      expect(mocks.request).not.toHaveBeenCalled();
    },
  );

  it("rejects mixed public/private DNS answers in either family", async () => {
    const { postOutboundWebhook } = await import("./transport");
    mocks.resolve6.mockResolvedValueOnce([
      "2606:4700::1111",
      "::ffff:169.254.169.254",
    ]);
    await expect(
      postOutboundWebhook("https://example.com", "{}", {}),
    ).resolves.toMatchObject({ error: "unsafe_destination" });
    mocks.resolve4.mockResolvedValueOnce(["8.8.8.8", "100.64.0.1"]);
    await expect(
      postOutboundWebhook("https://example.com", "{}", {}),
    ).resolves.toMatchObject({ error: "unsafe_destination" });
    expect(mocks.resolve4).toHaveBeenCalledWith("example.com.");
    expect(mocks.resolve6).toHaveBeenCalledWith("example.com.");
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("connects only to a validated address with TLS and Host for the original URL, and destroys redirect responses", async () => {
    const { postOutboundWebhook } = await import("./transport");
    const destroy = vi.fn();
    mocks.request.mockImplementation((_options, onResponse) => ({
      on: vi.fn().mockReturnThis(),
      end: () =>
        onResponse(
          Object.assign(new EventEmitter(), {
            statusCode: 302,
            headers: { location: "https://alternate.example.com" },
            destroy,
          }),
        ),
    }));
    await expect(
      postOutboundWebhook("https://example.com/hook?key=value", "{}", {
        "X-ClientSpace-Event": "file.approved",
      }),
    ).resolves.toEqual({ status: 302, error: "redirect", retryable: false });
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        hostname: "8.8.8.8",
        servername: "example.com",
        rejectUnauthorized: true,
        agent: false,
        headers: expect.objectContaining({
          Host: "example.com",
          "X-ClientSpace-Event": "file.approved",
        }),
        path: "/hook?key=value",
      }),
      expect.any(Function),
    );
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("does not trust the other family when DNS fails to resolve completely", async () => {
    const { postOutboundWebhook } = await import("./transport");
    mocks.resolve6.mockRejectedValueOnce(
      Object.assign(new Error(), { code: "SERVFAIL" }),
    );
    await expect(
      postOutboundWebhook("https://example.com", "{}", {}),
    ).resolves.toMatchObject({
      error: "dns_failed",
    });
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
