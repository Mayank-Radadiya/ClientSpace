import { expect, it } from "vitest";
import {
  createUploadKey,
  validateUploadFile,
  verifyUploadKey,
} from "./upload-keys";

const scope = {
  userId: "10000000-0000-4000-8000-000000000001",
  orgId: "10000000-0000-4000-8000-000000000002",
  projectId: "10000000-0000-4000-8000-000000000003",
  folderId: "10000000-0000-4000-8000-000000000004",
  fileSize: 4096,
  fileType: "application/pdf",
};
const secret = "test-upload-signing-key";
const limit = 1024 * 1024;

it.each([
  "../document.pdf",
  "files/document.pdf",
  "files\\document.pdf",
  "..",
  ".document.pdf",
])("rejects path-like names %s", (fileName) =>
  expect(() => createUploadKey(scope, fileName, limit, secret)).toThrow(),
);

it("rejects mismatched or unsupported extension and MIME combinations", () => {
  expect(() => createUploadKey(scope, "document.png", limit, secret)).toThrow(
    "must match",
  );
  expect(() =>
    createUploadKey(
      { ...scope, fileType: "text/html" },
      "document.html",
      limit,
      secret,
    ),
  ).toThrow("supported");
});

it("rejects oversized and empty files", () => {
  expect(() =>
    createUploadKey(
      { ...scope, fileSize: limit + 1 },
      "document.pdf",
      limit,
      secret,
    ),
  ).toThrow("File size");
  expect(() =>
    createUploadKey({ ...scope, fileSize: 0 }, "document.pdf", limit, secret),
  ).toThrow("File size");
});

it("produces a unique scoped file key and removes control characters from the name", () => {
  const fileName = "Project \u0000Brief.PDF";
  const key = createUploadKey(scope, fileName, limit, secret);
  expect(key.split("/").slice(0, 3)).toEqual([
    scope.orgId,
    scope.projectId,
    scope.folderId,
  ]);
  expect(key).toMatch(/\/[a-f0-9-]{36}_[A-Za-z0-9_-]{43}-Project_Brief\.pdf$/);
  expect(key).not.toBe(createUploadKey(scope, fileName, limit, secret));
  expect(
    createUploadKey(
      { ...scope, folderId: null },
      fileName,
      limit,
      secret,
    ).split("/")[2],
  ).toBe("root");
  expect(validateUploadFile({ ...scope, fileName }, limit)).toBe(
    "Project_Brief.pdf",
  );
});

it("binds finalization to the original uploader, scope, and file metadata", () => {
  const name = "project.pdf";
  const key = createUploadKey(scope, name, limit, secret);
  expect(verifyUploadKey(scope, key, name, limit, secret)).toBe(true);
  expect(
    verifyUploadKey({ ...scope, userId: "other" }, key, name, limit, secret),
  ).toBe(false);
  expect(
    verifyUploadKey({ ...scope, fileSize: 8192 }, key, name, limit, secret),
  ).toBe(false);
  expect(
    verifyUploadKey(
      { ...scope, existingAssetId: "other" },
      key,
      name,
      limit,
      secret,
    ),
  ).toBe(false);
  expect(
    verifyUploadKey(
      scope,
      key.replace(scope.folderId, "root"),
      name,
      limit,
      secret,
    ),
  ).toBe(false);
});
