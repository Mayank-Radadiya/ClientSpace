import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

const buckets = [
  "invoices-pdf",
  "contracts-pdf",
  "signatures",
  "project-files",
] as const;
type Bucket = (typeof buckets)[number];
type DocumentBucket = Exclude<Bucket, "project-files">;

export type PrivateObject<B extends Bucket = Bucket> = {
  bucket: B;
  key: string;
};

export const PRIVATE_DOCUMENT_TTL_SECONDS = 300;
export const PROJECT_ASSET_TTL_SECONDS = 3600;

export function privateObject<B extends Bucket>(
  bucket: B,
  key: string,
): PrivateObject<B> | null {
  const segments = key.split("/");
  if (
    !buckets.includes(bucket) ||
    key.length > 1024 ||
    /[\\%:?#\p{Cc}]/u.test(key) ||
    segments.some(
      (segment) =>
        !segment ||
        segment.trim() !== segment ||
        segment === "." ||
        segment === "..",
    ) ||
    buckets.some((name) => name === segments[0])
  )
    return null;

  return { bucket, key };
}

export function parseLegacySupabaseUrl<B extends Bucket>(
  value: string,
  expectedBucket: B,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): PrivateObject<B> | null {
  // Match the raw path before URL parsing can normalize dot segments.
  const match =
    /^(https?:\/\/[^/?#]+)\/storage\/v1\/object\/public\/([^/?#]+)\/([^?#]+)$/.exec(
      value,
    );
  if (!match || !supabaseUrl || match[2] !== expectedBucket) return null;

  try {
    const url = new URL(match[1]!);
    if (
      url.username ||
      url.password ||
      url.origin !== new URL(supabaseUrl).origin
    )
      return null;
    const parts = match[3]!.split("/").map(decodeURIComponent);
    if (parts.some((part) => part.includes("/"))) return null;
    return privateObject(expectedBucket, parts.join("/"));
  } catch {
    return null;
  }
}

export function resolvePrivateDocument<B extends DocumentBucket>(
  bucket: B,
  reference: string | null,
  orgId: string,
  documentId: string,
): PrivateObject<B> | null {
  if (!reference) return null;
  const object =
    reference.startsWith("http://") || reference.startsWith("https://")
      ? parseLegacySupabaseUrl(reference, bucket)
      : privateObject(bucket, reference);
  const parts = object?.key.split("/");
  return parts?.length === 3 && parts[0] === orgId && parts[1] === documentId
    ? object
    : null;
}

/** Sign an already-authorized object for at most the bucket's allowed lifetime. */
export async function createShortLivedSignedUrl(
  {
    bucket,
    key,
    expiresInSeconds,
    download,
  }: PrivateObject & {
    expiresInSeconds: number;
    download?: string | true;
  },
  client?: SupabaseClient,
): Promise<string | null> {
  if (
    !privateObject(bucket, key) ||
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds < 1
  )
    return null;

  const maxTtl =
    bucket === "project-files"
      ? PROJECT_ASSET_TTL_SECONDS
      : PRIVATE_DOCUMENT_TTL_SECONDS;
  const { data, error } = await (client ?? createAdminClient()).storage
    .from(bucket)
    .createSignedUrl(key, Math.min(expiresInSeconds, maxTtl), { download });
  return error ? null : (data?.signedUrl ?? null);
}
