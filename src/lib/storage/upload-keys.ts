import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const extensionsByMime: Readonly<Record<string, readonly string[]>> = {
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/svg+xml": ["svg"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "application/pdf": ["pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    "docx",
  ],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [
    "pptx",
  ],
  "application/zip": ["zip"],
  "application/x-rar-compressed": ["rar"],
  "image/vnd.adobe.photoshop": ["psd"],
  "application/postscript": ["ai", "eps", "ps"],
  "application/x-figma": ["fig"],
  "application/x-sketch": ["sketch"],
};

export class UploadValidationError extends Error {}

export function validateUploadFile(
  {
    fileName,
    fileType,
    fileSize,
  }: { fileName: string; fileType: string; fileSize: number },
  maxBytes: number,
): string {
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > maxBytes) {
    throw new UploadValidationError(
      `File size must be between 1 byte and ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    );
  }

  const name = fileName.replace(/\p{Cc}/gu, "").trim();
  if (
    !name ||
    name.startsWith(".") ||
    /[/\\:%?#]/.test(name) ||
    name.length > 255
  ) {
    throw new UploadValidationError("Choose a valid file name.");
  }

  const dot = name.lastIndexOf(".");
  const extension = name.slice(dot + 1).toLowerCase();
  const permitted =
    Object.hasOwn(extensionsByMime, fileType) &&
    extensionsByMime[fileType]?.includes(extension);
  if (dot < 1 || !permitted) {
    throw new UploadValidationError(
      "The file extension and file type must match a supported format.",
    );
  }

  const baseName = name
    .slice(0, dot)
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .slice(0, 130);
  return `${baseName}.${extension}`;
}

type UploadScope = {
  orgId: string;
  userId: string;
  projectId: string;
  folderId?: string | null;
  existingAssetId?: string | null;
  fileType: string;
  fileSize: number;
};

function directory({ orgId, projectId, folderId }: UploadScope): string {
  return [orgId, projectId, folderId ?? "root"].join("/");
}

function uploadTag(
  scope: UploadScope,
  id: string,
  safeName: string,
  secret: string,
): Buffer {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "project-file-upload-v1",
        directory(scope),
        scope.userId,
        scope.existingAssetId ?? null,
        // Keep the v1 field position for uploads issued before auto-approval was removed.
        null,
        scope.fileType,
        scope.fileSize,
        id,
        safeName,
      ]),
    )
    .digest();
}

/** Create an opaque key carrying proof of the scoped upload request. */
export function createUploadKey(
  scope: UploadScope,
  fileName: string,
  maxBytes: number,
  secret: string,
): string {
  const safeName = validateUploadFile({ ...scope, fileName }, maxBytes);
  if (
    [
      scope.orgId,
      scope.projectId,
      ...(scope.folderId ? [scope.folderId] : []),
    ].some((segment) => !z.uuid().safeParse(segment).success)
  )
    throw new UploadValidationError("Invalid upload folder or project.");

  const id = randomUUID();
  const tag = uploadTag(scope, id, safeName, secret).toString("base64url");
  return `${directory(scope)}/${id}_${tag}-${safeName}`;
}

/** Verify that the server issued this key to the current uploader for these details. */
export function verifyUploadKey(
  scope: UploadScope,
  key: string,
  fileName: string | undefined,
  maxBytes: number,
  secret: string,
): boolean {
  const prefix = `${directory(scope)}/`;
  if (!key.startsWith(prefix) || key.length > 375) return false;

  const match =
    /^([a-f0-9-]{36})_([A-Za-z0-9_-]{43})-([A-Za-z0-9_-]+\.[a-z0-9]+)$/.exec(
      key.slice(prefix.length),
    );
  if (!match) return false;
  const id = match[1]!;
  const tag = match[2]!;
  const safeName = match[3]!;
  if (
    validateUploadFile(
      { ...scope, fileName: fileName ?? safeName },
      maxBytes,
    ) !== safeName
  )
    return false;

  const expected = uploadTag(scope, id, safeName, secret).toString("base64url");
  return timingSafeEqual(Buffer.from(tag), Buffer.from(expected));
}
