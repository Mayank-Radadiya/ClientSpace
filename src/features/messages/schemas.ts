import { z } from "zod";

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_SUBJECT_LENGTH = 160;
export const messageBody = z.string().trim().min(1).max(MAX_MESSAGE_LENGTH);
export const threadId = z.string().uuid();
const workspace = z
  .object({
    orgId: threadId,
    userId: threadId,
    role: z.string().min(1).max(16),
  })
  .strict();
export type MessagingWorkspace = z.infer<typeof workspace>;

const cursor = z
  .object({
    id: threadId,
    at: z.string().datetime({ precision: 6 }),
  })
  .strict();
// The browser includes a direction on every infinite-query request.
const direction = z.literal("forward").optional();
const page = {
  workspace: workspace.optional(),
  direction,
  cursor: cursor.optional(),
  limit: z.number().int().min(1).max(50).default(20),
};

export const listThreadInput = z
  .object({
    ...page,
    search: z.string().trim().max(160).optional(),
    unreadOnly: z.boolean().default(false),
  })
  .strict();

export const getThreadInput = z.object({ ...page, threadId }).strict();
export const createThreadInput = z
  .object({
    workspace: workspace.optional(),
    clientId: threadId.optional(),
    projectId: threadId.optional(),
    subject: z.string().trim().min(1).max(MAX_SUBJECT_LENGTH),
    body: messageBody,
  })
  .strict();

export const sendMessageInput = z
  .object({ threadId, body: messageBody, workspace: workspace.optional() })
  .strict();
export const markReadInput = z
  .object({ threadId, messageId: threadId, workspace: workspace.optional() })
  .strict();

export const optionsInput = z
  .object({
    kind: z.enum(["clients", "projects"]),
    workspace: workspace.optional(),
    clientId: threadId.optional(),
    search: z.string().trim().max(160).optional(),
    cursor: threadId.optional(),
    direction,
  })
  .strict();
