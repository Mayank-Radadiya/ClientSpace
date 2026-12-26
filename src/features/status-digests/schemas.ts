import { z } from "zod";

export const digestId = z.string().uuid();
export function validDigestText(value: string) {
  return !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value);
}
export const digestScope = z
  .string()
  .max(90)
  .refine(validDigestText)
  .optional();
export const digestStatus = z.enum(["draft", "sent"]);
export const digestPeriod = z
  .object({
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
  })
  .refine(
    ({ periodStart, periodEnd }) => {
      const days =
        (Date.parse(periodEnd) - Date.parse(periodStart)) / 86_400_000;
      return days >= 0 && days <= 6 && periodStart >= "0001-01-01";
    },
    { path: ["periodEnd"], message: "Choose a period of one to seven days." },
  );

export const digestSummaryLimit = 6_000;
export const changeOrderLimit = 20;
export const changeOrderLength = 500;
export const changeOrdersSchema = z
  .array(
    z.string().trim().min(1).max(changeOrderLength).refine(validDigestText),
  )
  .max(changeOrderLimit);
export const digestCopy = z.strictObject({
  summaryMarkdown: z
    .string()
    .trim()
    .min(1)
    .max(digestSummaryLimit)
    .refine(validDigestText),
  changeOrders: changeOrdersSchema,
});

const revision = z.iso.datetime({ precision: 3 });
const page = z.number().int().min(1).max(2_000).default(1);
export const teamListInput = z.object({
  scope: digestScope,
  status: digestStatus.optional(),
  digestId: digestId.optional(),
  page,
});
export const portalListInput = z.object({
  scope: digestScope,
  digestId: digestId.optional(),
  page,
});
export const generateInput = digestPeriod.safeExtend({
  projectId: digestId,
  scope: digestScope,
});
const emailTarget = z.object({ id: digestId, scope: digestScope });
export const retryEmailInput = emailTarget.extend({
  confirmResendAfterUnknown: z.boolean().optional(),
});
const editTarget = z.object({
  id: digestId,
  revision,
  scope: digestScope,
});
export const publishInput = emailTarget.extend({
  reviewHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export const editInput = editTarget.extend(digestCopy.shape);

export type DigestPeriod = z.infer<typeof digestPeriod>;
export type DigestCopy = z.infer<typeof digestCopy>;
