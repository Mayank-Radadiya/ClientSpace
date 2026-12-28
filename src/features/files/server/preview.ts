import { createClient } from "@/lib/supabase/server";
import { privateObject } from "@/lib/storage/private-documents";

const PREVIEW_TTL_SECONDS = 300;
const SIGNING_CONCURRENCY = 6;

async function bucket() {
  return (await createClient()).storage.from("project-files");
}

async function sign(
  storage: Awaited<ReturnType<typeof bucket>>,
  path: string | null,
) {
  if (!path || !privateObject("project-files", path)) return null;
  const { data, error } = await storage.createSignedUrl(
    path,
    PREVIEW_TTL_SECONDS,
  );
  if (data?.signedUrl && !error) return data.signedUrl;

  // Storage may report missing objects through either its HTTP status or error code.
  if (error) {
    const status = error.status;
    const code = error.statusCode;
    if (
      status === 404 ||
      code === "404" ||
      code === "NoSuchKey" ||
      code === "not_found" ||
      (status === 400 && /^object not found$/i.test(error.message))
    )
      return null;
  }
  throw new Error("Could not open file. Please try again.", { cause: error });
}

/** Sign an authorized current version for inline preview. */
export async function signProjectFile(path: string) {
  return sign(await bucket(), path);
}

/** Sign authorized versions in small batches after the tenant transaction has closed. */
export async function signProjectFiles(paths: Array<string | null>) {
  if (!paths.some(Boolean)) return paths.map(() => null);
  const storage = await bucket();
  const urls: Array<string | null> = [];
  for (let offset = 0; offset < paths.length; offset += SIGNING_CONCURRENCY) {
    const batch = paths.slice(offset, offset + SIGNING_CONCURRENCY);
    urls.push(...(await Promise.all(batch.map((path) => sign(storage, path)))));
  }
  return urls;
}
