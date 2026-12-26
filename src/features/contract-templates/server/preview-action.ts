"use server";

import { createTRPCContext } from "@/lib/trpc/init";
import { contractTemplatesRouter } from "./router";
import { previewInput } from "./inputs";

/** Preview unsaved source via POST so a full document can fit in the request body. */
export async function previewTemplateSource(input: unknown) {
  try {
    const ctx = await createTRPCContext();
    if (!ctx) return null;
    const selection = previewInput.safeParse(input);
    if (!selection.success || !("bodyHtml" in selection.data)) return null;
    return await contractTemplatesRouter
      .createCaller(ctx)
      .preview(selection.data);
  } catch {
    return null;
  }
}
