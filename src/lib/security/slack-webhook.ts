/** Validate the exact Slack destination, including its original authority. */
export function parseSlackWebhookUrl(value: string): URL | null {
  if (!/^https:\/\/hooks\.slack\.com(?:[/?#]|$)/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "hooks.slack.com" &&
      !url.port &&
      !url.username &&
      !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

/** Post to a saved Slack webhook under the same policy as setup. */
export async function postSlackWebhook(
  destination: string,
  payload: object,
): Promise<void> {
  const url = parseSlackWebhookUrl(destination);
  if (!url) throw new Error("Invalid Slack webhook URL.");

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok && (await response.text()) === "ok") return;
    if (!response.ok) await response.body?.cancel();
  } catch {
    throw new Error("Slack webhook request failed.");
  }
  throw new Error("Slack rejected the webhook request.");
}
