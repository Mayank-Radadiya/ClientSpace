"use server";

import { createTRPCContext } from "@/lib/trpc/init";
import { contractTemplatesRouter } from "./router";
import { previewInput } from "./inputs";

/** Preview unsaved source via POST so a full document can fit in the request body. */
export async function previewTemplateSource(input: unknown) {
  const selection = previewInput.safeParse(input);
  if (!selection.success || !("bodyHtml" in selection.data)) {
    return { status: "invalid" } as const;
  }

  try {
    const ctx = await createTRPCContext();
    if (!ctx) return { status: "unauthorized" } as const;
    const data = await contractTemplatesRouter
      .createCaller(ctx)
      .preview(selection.data);
    return { status: "ready", data } as const;
  } catch {
    console.error(
      "[previewTemplateSource] Could not render the contract preview.",
    );
    return { status: "unavailable" } as const;
  }
}
