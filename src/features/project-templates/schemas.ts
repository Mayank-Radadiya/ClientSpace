import { z } from "zod";

export const blueprintLimit = 50;
export const idSchema = z.strictObject({ id: z.uuid() });
export type WorkspaceView = { orgId: string; userId: string };
export const pageShape = {
  cursor: z.uuid().optional(),
  direction: z.literal("forward").optional(),
  view: z.strictObject({ orgId: z.uuid(), userId: z.uuid() }).optional(),
};
export const pageSchema = z.strictObject(pageShape);

const title = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((value) => !/\p{Cc}/u.test(value), "Remove control characters.");
const description = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => !value.includes("\0"), "Remove null characters.")
  .nullable()
  .optional();

export const actionUrl = z
  .string()
  .max(300)
  .regex(
    /^\/portal\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?![\s\S])/,
    "Use a portal path such as /portal/documents.",
  );

const folderName = z
  .string()
  .min(1)
  .max(100)
  .refine(
    (value) =>
      value === value.trim() && !value.startsWith(".") && !value.endsWith("."),
    "Folder names cannot start or end with whitespace or a dot.",
  )
  .refine(
    (value) => !/[/\\\p{Cc}]/u.test(value) && !value.includes(".."),
    "Use a folder name without slashes, double dots, or control characters.",
  );

export const checklistItemSchema = z.strictObject({
  itemKey: z
    .string()
    .max(64)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/,
      "Use lowercase letters, numbers, and hyphens for the item key.",
    ),
  title,
  description,
  required: z.boolean().default(true),
  actionUrl: actionUrl.nullable().optional(),
});

const blueprintShape = {
  milestonesJson: z
    .array(z.strictObject({ title, description }))
    .max(blueprintLimit)
    .default([]),
  foldersJson: z
    .array(folderName)
    .max(blueprintLimit)
    .refine(
      (names) =>
        new Set(names.map((name) => name.toLowerCase())).size === names.length,
      "Use a different name for each folder.",
    )
    .default([]),
  checklistJson: z
    .array(checklistItemSchema)
    .max(blueprintLimit)
    .refine(
      (items) =>
        new Set(items.map((item) => item.itemKey)).size === items.length,
      "Use a different key for each checklist item.",
    )
    .default([]),
};

export const blueprintSchema = z.strictObject(blueprintShape);
export const templateInput = z.strictObject({
  name: title,
  description,
  ...blueprintShape,
});
export const expectedWorkspace = { expectedOrgId: z.uuid() };
export const templateUpdate = templateInput.extend({
  ...idSchema.shape,
  ...expectedWorkspace,
});
export const instantiateInput = z.strictObject({
  templateId: z.uuid(),
  clientId: z.uuid(),
  name: title.optional(),
  deadline: z.iso.date(),
});

export const projectReference = z.strictObject({ projectId: z.uuid() });
export const checklistPage = projectReference.extend(pageShape);
export const checklistItemId = projectReference.extend(idSchema.shape);
const sortOrder = z.number().int().min(0).max(10_000).default(0);
export const createChecklistInput = checklistItemSchema.extend({
  ...projectReference.shape,
  sortOrder,
});
export const updateChecklistInput = createChecklistInput.extend({
  ...idSchema.shape,
  status: z.enum(["pending", "completed", "skipped"]),
});

export type TemplateInput = z.input<typeof templateInput>;
export type Blueprint = z.output<typeof blueprintSchema>;

export const defaultChecklist: Blueprint["checklistJson"] = [
  {
    itemKey: "intake",
    title: "Share your project brief",
    description:
      "Message your team with your goals, timeline, and any key requirements.",
    required: true,
    actionUrl: "/portal/messages",
  },
  {
    itemKey: "assets",
    title: "Upload project assets",
    description:
      "Share brand files, reference materials, and other assets the team needs.",
    required: true,
  },
  {
    itemKey: "contract",
    title: "Review and sign the contract",
    description: "Open Documents to find your contract.",
    required: true,
    actionUrl: "/portal/documents",
  },
  {
    itemKey: "deposit",
    title: "Pay the deposit",
    description: "Open Invoices to find and pay the deposit invoice.",
    required: true,
    actionUrl: "/portal/invoices",
  },
];
