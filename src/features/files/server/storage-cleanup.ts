import { eq, or } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { organizations, users } from "@/db/schema";
import { createAdminClient } from "@/lib/supabase/admin";

type Bucket = "org-assets" | "project-files";

/** Retry a committed cleanup after checking for live references on each attempt. */
export async function cleanupUnreferencedObjects(
  bucket: Bucket,
  paths: string[],
  getRetainedPaths: () => Promise<ReadonlySet<string>>,
  recovery: Record<string, string> | { paths: string[] } = { paths },
) {
  let candidates = [...new Set(paths)];
  for (let attempt = 0; attempt < 2 && candidates.length > 0; attempt++) {
    try {
      const retained = await getRetainedPaths();
      candidates = candidates.filter((path) => !retained.has(path));
      if (candidates.length === 0) return true;
      const { error } = await createAdminClient()
        .storage.from(bucket)
        .remove(candidates);
      if (!error) return true;
    } catch {
      // A failed reference check leaves the object in place for the next attempt.
    }
  }

  if (candidates.length === 0) return true;
  console.error("storage.cleanup_pending", { bucket, ...recovery });
  return false;
}

/** Delete only a canonical org-assets URL under the avatar or brand's owner prefix. */
export async function cleanupOrgAsset(
  reference: string | null,
  prefix: string,
) {
  if (!reference || !URL.canParse(reference)) return;
  const url = new URL(reference);
  const publicPrefix = "/storage/v1/object/public/org-assets/";
  if (!url.pathname.startsWith(publicPrefix)) return;
  const path = url.pathname.slice(publicPrefix.length);
  const name = path.slice(prefix.length);
  if (!path.startsWith(prefix) || !/^[a-zA-Z0-9-]+\.[a-z0-9]+$/.test(name))
    return;

  // Only delete paths issued by this Supabase project.
  let canonical: string;
  try {
    canonical = createAdminClient()
      .storage.from("org-assets")
      .getPublicUrl(path).data.publicUrl;
  } catch {
    console.error("storage.cleanup_pending", {
      bucket: "org-assets",
      paths: [path],
    });
    return;
  }
  if (canonical !== reference) return;

  await cleanupUnreferencedObjects("org-assets", [path], async () => {
    const retained = await withSystemRLS(async (tx) => {
      // Wait for any in-flight pointer update before checking a failed attachment.
      if (prefix.startsWith("avatars/")) {
        const userId = prefix.split("/")[1]!;
        await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, userId))
          .for("update");
      } else {
        await tx
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.id, prefix.slice(0, -1)))
          .for("update");
      }

      const owner = await tx.query.users.findFirst({
        where: eq(users.avatarUrl, canonical),
        columns: { id: true },
      });
      if (owner) return true;
      return Boolean(
        await tx.query.organizations.findFirst({
          where: or(
            eq(organizations.logoUrl, canonical),
            eq(organizations.logoMarkUrl, canonical),
            eq(organizations.faviconUrl, canonical),
          ),
          columns: { id: true },
        }),
      );
    });
    return new Set(retained ? [path] : []);
  });
}
