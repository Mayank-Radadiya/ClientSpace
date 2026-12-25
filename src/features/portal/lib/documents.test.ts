import { describe, expect, it } from "vitest";
import { groupDocumentCategories } from "./documents";

describe("groupDocumentCategories", () => {
  it("counts each asset under its recorded file kind", () => {
    expect(
      groupDocumentCategories([
        { type: "application/pdf" },
        { type: " Application/PDF; charset=binary " },
        { type: "image/png" },
        { type: "image/jpeg" },
        { type: "image/vnd.adobe.photoshop" },
        { type: "application/x-figma" },
        {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
        {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
        {
          type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        },
        { type: "application/zip" },
        { type: "application/octet-stream" },
      ]),
    ).toEqual([
      { kind: "Archives", count: 1 },
      { kind: "Design files", count: 2 },
      { kind: "Documents", count: 1 },
      { kind: "Images", count: 2 },
      { kind: "Other files", count: 1 },
      { kind: "PDFs", count: 2 },
      { kind: "Presentations", count: 1 },
      { kind: "Spreadsheets", count: 1 },
    ]);
  });

  it("returns no categories for a project with no assets", () => {
    expect(groupDocumentCategories([])).toEqual([]);
  });
});
