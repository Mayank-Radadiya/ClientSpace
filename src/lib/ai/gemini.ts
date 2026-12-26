import { z } from "zod";

const endpoint =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
const maxResponseBytes = 128 * 1024;
const requestTimeoutMs = 15_000;

const modelResponse = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().nullish(),
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().nullish() })).nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().nullish(),
      candidatesTokenCount: z.number().nullish(),
      totalTokenCount: z.number().nullish(),
    })
    .nullish(),
});

async function readModelResponse(response: Response) {
  if (!response.body) throw new Error("Gemini returned an empty response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxResponseBytes) {
        void reader.cancel().catch(() => undefined);
        throw new Error("Gemini returned too much data.");
      }
      text += decoder.decode(value, { stream: true });
    }
    return modelResponse.parse(JSON.parse(text + decoder.decode()));
  } finally {
    reader.releaseLock();
  }
}

/** Request bounded JSON content while leaving retry and output policy to the caller. */
export async function requestGemini(apiKey: string, body: string) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body,
    signal: AbortSignal.timeout(requestTimeoutMs),
    redirect: "error",
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    return {
      ok: false,
      status: response.status,
      statusText: response.statusText,
    } as const;
  }
  return { ok: true, data: await readModelResponse(response) } as const;
}
