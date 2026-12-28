import { z } from "zod";
import {
  createFileVersion,
  getUploadToken,
} from "@/features/files/server/actions";

const uploadToken = z.object({
  signedUrl: z.string().min(1),
  storagePath: z.string().min(1),
  pendingAssetName: z.string().min(1),
});

export type ClientUpload = {
  id: string;
  file: File;
  stored?: { storagePath: string; fileName: string };
  error?: string;
};

export async function uploadClientFile(
  scope: { projectId: string; folderId: string },
  entry: ClientUpload,
): Promise<ClientUpload | null> {
  const { file } = entry;
  let stored = entry.stored;
  try {
    if (!stored) {
      const token = await getUploadToken({
        ...scope,
        existingAssetId: null,
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
      });
      const parsed = uploadToken.safeParse(token.data);
      if (token.error || !parsed.success) {
        return { ...entry, error: token.error ?? "Could not prepare upload." };
      }
      const { signedUrl, storagePath, pendingAssetName } = parsed.data;
      const response = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) return { ...entry, error: "Could not transfer file." };
      stored = { storagePath, fileName: pendingAssetName };
    }

    const result = await createFileVersion({
      ...scope,
      ...stored,
      fileType: file.type,
      fileSize: file.size,
      existingAssetId: null,
    });
    return result.success
      ? null
      : {
          ...entry,
          stored,
          error: result.error ?? "Could not save the uploaded file.",
        };
  } catch {
    return {
      ...entry,
      stored,
      error: stored
        ? "Could not save the uploaded file."
        : "Could not transfer file.",
    };
  }
}
