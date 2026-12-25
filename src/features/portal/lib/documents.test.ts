import { describe, expect, it } from "vitest";
import { groupProjectDocuments } from "./documents";

describe("groupProjectDocuments", () => {
  it("combines MIME counts by file kind and keeps projects separate", () => {
    const projects = [
      { id: "one", name: "First project" },
      { id: "two", name: "Second project" },
      { id: "empty", name: "Empty project" },
    ];

    expect(
      groupProjectDocuments(projects, [
        { projectId: "one", type: "application/pdf", count: 3 },
        {
          projectId: "one",
          type: " Application/PDF; charset=binary ",
          count: 2,
        },
        { projectId: "one", type: "image/png", count: 4 },
        { projectId: "one", type: "image/jpeg", count: 2 },
        { projectId: "one", type: "image/vnd.adobe.photoshop", count: 7 },
        { projectId: "two", type: "application/pdf", count: 11 },
        { projectId: "two", type: "application/octet-stream", count: 1 },
        { projectId: "two", type: "application/zip", count: 4 },
        {
          projectId: "two",
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          count: 2,
        },
        {
          projectId: "two",
          type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          count: 3,
        },
        {
          projectId: "two",
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          count: 5,
        },
        { projectId: "outside", type: "image/png", count: 30 },
      ]),
    ).toEqual([
      {
        ...projects[0],
        categories: [
          { kind: "Design files", count: 7 },
          { kind: "Images", count: 6 },
          { kind: "PDFs", count: 5 },
        ],
      },
      {
        ...projects[1],
        categories: [
          { kind: "Archives", count: 4 },
          { kind: "Documents", count: 2 },
          { kind: "Other files", count: 1 },
          { kind: "PDFs", count: 11 },
          { kind: "Presentations", count: 3 },
          { kind: "Spreadsheets", count: 5 },
        ],
      },
      { ...projects[2], categories: [] },
    ]);
  });
});
