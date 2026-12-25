import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSlackWebhookUrl, postSlackWebhook } from "./slack-webhook";

const webhook = "https://hooks.slack.com/services/test/team/token";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Slack webhook destination", () => {
  it("accepts the HTTPS Slack webhook origin", () => {
    expect(parseSlackWebhookUrl(webhook)?.href).toBe(webhook);
  });

  it.each([
    "http://hooks.slack.com/services/test",
    "https://slack.com/services/test",
    "https://test.hooks.slack.com/services/test",
    "https://hooks.slack.com.example/services/test",
    "https://user:pass@hooks.slack.com/services/test",
    "https://hooks.slack.com:8000/services/test",
    "https://hooks.slack.com:443/services/test",
  ])("rejects %s", (destination) => {
    expect(parseSlackWebhookUrl(destination)).toBeNull();
  });

  it("posts with a five-second timeout and redirect rejection", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", fetch);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await postSlackWebhook(webhook, { text: "test" });
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(fetch).toHaveBeenCalledWith(
      new URL(webhook),
      expect.objectContaining({
        method: "POST",
        redirect: "error",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("rejects a saved invalid destination without attempting a request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(postSlackWebhook("https://example.com", {})).rejects.toThrow(
      "Invalid Slack webhook URL.",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
