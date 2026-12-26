import { expect, it } from "vitest";
import { actionUrl, blueprintSchema, pageSchema } from "./schemas";

it.each(["../Assets", "A..B", "/", ".", "A\\B", "A\0B"])(
  "rejects an unsafe folder name %j",
  (name) => {
    expect(blueprintSchema.safeParse({ foldersJson: [name] }).success).toBe(
      false,
    );
  },
);

it.each([
  "javascript:alert(1)",
  "//evil.com",
  "/portal//documents",
  "/portal/../settings",
  "/portal/%2e%2e/settings",
  "/portal/%252e%252e/settings",
  "/portal/%2Fdocuments",
  "/portal/\\documents",
  "/portal/documents\n",
  "/portal/documents?next=//evil.com",
  "/portal/documents#section",
  "/portal",
])("rejects noncanonical portal action %j", (path) => {
  expect(actionUrl.safeParse(path).success).toBe(false);
});

it("accepts canonical portal action paths", () => {
  expect(actionUrl.parse("/portal/projects/abc/files")).toBe(
    "/portal/projects/abc/files",
  );
});

it("bounds each blueprint collection", () => {
  for (const blueprint of [
    { milestonesJson: Array.from({ length: 51 }, () => ({ title: "Review" })) },
    { foldersJson: Array.from({ length: 51 }, (_, i) => `Folder ${i}`) },
    {
      checklistJson: Array.from({ length: 51 }, (_, i) => ({
        itemKey: `item-${i}`,
        title: "Review",
      })),
    },
  ]) {
    expect(blueprintSchema.safeParse(blueprint).success).toBe(false);
  }
});

it("rejects duplicate checklist keys", () => {
  expect(
    blueprintSchema.safeParse({
      checklistJson: [
        { itemKey: "review", title: "Review" },
        { itemKey: "review", title: "Approve" },
      ],
    }).success,
  ).toBe(false);
});

it("rejects extra fields in nested blueprint input", () => {
  expect(
    blueprintSchema.safeParse({
      milestonesJson: [{ title: "Review", orgId: "other" }],
    }).success,
  ).toBe(false);
});

it("accepts the forward pagination marker sent by the browser", () => {
  expect(pageSchema.safeParse({ direction: "forward" }).success).toBe(true);
});
