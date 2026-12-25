// Run with service credentials after document readers support signed URLs.
// bun run src/db/seed/setup-invoice-storage.ts

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const FILE_SIZE_LIMIT = 10 * 1024 * 1024;
const DOCUMENT_BUCKETS = {
  "invoices-pdf": "application/pdf",
  "contracts-pdf": "application/pdf",
  signatures: "image/png",
};

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing Supabase URL or service role key");
  }

  const { storage } = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { data: existing, error: listError } = await storage.listBuckets();
  if (listError) throw listError;

  for (const [name, mimeType] of Object.entries(DOCUMENT_BUCKETS)) {
    const options = {
      public: false,
      fileSizeLimit: FILE_SIZE_LIMIT,
      allowedMimeTypes: [mimeType],
    };
    const bucketExists = existing.some((bucket) => bucket.id === name);
    const { error } = bucketExists
      ? await storage.updateBucket(name, options)
      : await storage.createBucket(name, options);

    if (error) throw new Error(`Failed to configure ${name}: ${error.message}`);
    console.log(`Configured private bucket "${name}".`);
  }
}

main().catch((error: unknown) => {
  console.error("Storage setup failed:", error);
  process.exitCode = 1;
});
