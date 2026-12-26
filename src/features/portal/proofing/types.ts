import { z } from "zod";

const authorSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string(),
  avatarUrl: z.string().nullable(),
  role: z.string().nullable(),
});

export const replySchema = z.object({
  id: z.string(),
  body: z.string(),
  parentId: z.string().nullable(),
  createdAt: z.union([z.string(), z.date()]),
  resolved: z.boolean(),
  author: authorSchema,
});

export const annotationSchema = replySchema.extend({
  metadata: z
    .object({
      x: z.number(),
      y: z.number(),
      page: z.number().nullable(),
      resolved: z.boolean(),
      pinNumber: z.number(),
    })
    .nullable(),
  replies: z.array(replySchema),
});

export type Reply = z.infer<typeof replySchema>;
export type Annotation = z.infer<typeof annotationSchema>;

const broadcastFields = z.object({
  comment: z.unknown().optional(),
  commentId: z.unknown().optional(),
});

const broadcastSchema = broadcastFields.extend({
  payload: broadcastFields.nullish(),
});

export function readProofingBroadcast(input: unknown) {
  const parsed = broadcastSchema.safeParse(input);
  if (!parsed.success) return null;
  const { payload, comment, commentId } = parsed.data;
  return {
    comment: payload?.comment || comment,
    commentId: payload?.commentId || commentId,
  };
}
