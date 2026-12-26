import { z } from "zod";

export const shareTokenSchema = z
  .string()
  .length(43)
  .regex(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/);

export const shareTargetSchema = z.object({
  entityType: z.enum(["project", "asset"]),
  entityId: z.uuid(),
});

export const SHARE_LINK_PAGE_SIZE = 20;

export const listShareLinksSchema = shareTargetSchema.extend({
  offset: z.number().int().nonnegative().optional(),
});

export const sharePasswordSchema = z.string().min(8).max(128);

export const createShareLinkSchema = shareTargetSchema.extend({
  expiresAt: z.iso
    .datetime()
    .refine(
      (value) => Date.parse(value) > Date.now(),
      "Choose a future expiration.",
    )
    .optional(),
  maxViews: z.number().int().positive().max(2_147_483_647).optional(),
  password: sharePasswordSchema.optional(),
});

export const revokeShareLinkSchema = z.object({ id: z.uuid() });
export const unlockShareSchema = z.object({ password: sharePasswordSchema });

export type ShareTarget = z.infer<typeof shareTargetSchema>;
