import { z } from "zod";

export const PROOFING_CHANGE_EVENT = "annotation:changed";
export const MAX_PROOFING_BODY_LENGTH = 16_384;

export const proofingScopeSchema = z.strictObject({
  assetId: z.uuid(),
  orgId: z.uuid(),
});

const authorSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(255).nullable(),
  email: z.string().max(320),
  avatarUrl: z.string().max(4096).nullable(),
  role: z.string().max(64).nullable(),
});

export const replySchema = z.object({
  id: z.string().max(64),
  body: z.string().max(MAX_PROOFING_BODY_LENGTH),
  parentId: z.string().max(64).nullable(),
  createdAt: z.union([
    z.iso
      .datetime({ offset: true })
      .refine((value) => !Number.isNaN(Date.parse(value))),
    z.date(),
  ]),
  resolved: z.boolean(),
  author: authorSchema,
});

export const annotationSchema = replySchema.extend({
  metadata: z
    .object({
      x: z.number().finite().min(0).max(100),
      y: z.number().finite().min(0).max(100),
      page: z.number().int().positive().nullable(),
      resolved: z.boolean(),
      pinNumber: z.number().int().positive(),
    })
    .nullable(),
  replies: z.array(replySchema),
});

export type Reply = z.infer<typeof replySchema>;
export type Annotation = z.infer<typeof annotationSchema>;

const proofingBroadcastSchema = z.strictObject({
  type: z.literal("broadcast"),
  event: z.literal(PROOFING_CHANGE_EVENT),
  payload: proofingScopeSchema,
});

export function isProofingChangeFor(
  input: unknown,
  scope: z.infer<typeof proofingScopeSchema>,
): boolean {
  const hint = proofingBroadcastSchema.safeParse(input);
  return (
    hint.success &&
    hint.data.payload.assetId === scope.assetId &&
    hint.data.payload.orgId === scope.orgId
  );
}
