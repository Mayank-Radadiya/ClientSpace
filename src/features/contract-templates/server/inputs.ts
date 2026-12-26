import { z } from "zod";
import { currencyEnum } from "@/db/schema";
import {
  libraryHtmlLengthMessage,
  maxLibraryHtmlLength,
} from "../lib/variables";

const name = z.string().trim().min(1).max(255);
const bodyHtml = z.string().max(maxLibraryHtmlLength, libraryHtmlLengthMessage);
const id = z.string().uuid();

export const recordInput = z.object({ id });
export const pageInput = z.object({
  offset: z.number().int().nonnegative().max(10_000).default(0),
  search: z.string().trim().max(100).default(""),
});
export const templateInput = z.object({
  name,
  description: z.string().trim().max(1000).default(""),
  bodyHtml,
});
export const clauseInput = z.object({ title: name, category: name, bodyHtml });
export const updateTemplateInput = templateInput
  .partial({ bodyHtml: true })
  .extend(recordInput.shape);
export const updateClauseInput = clauseInput
  .partial({ bodyHtml: true })
  .extend(recordInput.shape);

const mergeDetails = {
  totalCents: z.number().int().min(0).max(2_147_483_647).optional(),
  currency: z.enum(currencyEnum.enumValues).optional(),
};
const selection = {
  clientId: id.optional(),
  projectId: id.optional(),
  ...mergeDetails,
};

export const previewInput = z.union([
  z.object({ templateId: id, ...selection }).strict(),
  z.object({ bodyHtml, ...selection }).strict(),
]);

export const draftInput = z.object({
  templateId: id,
  clientId: id,
  projectId: id.optional(),
  ...mergeDetails,
});

export const projectsInput = pageInput.extend({ clientId: id });
export const supportedCurrencies = currencyEnum.enumValues;

export type Selection = z.infer<typeof draftInput>;
