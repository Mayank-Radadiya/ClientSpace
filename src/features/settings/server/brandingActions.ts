"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import DOMPurify from "isomorphic-dompurify";
import { and, eq, exists, inArray } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { organizations, orgMemberships } from "@/db/schema";
import { cleanupOrgAsset } from "@/features/files/server/storage-cleanup";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/auth/session";
import { updateOrganizationSettings } from "./updateOrganizationSettings";

// ─── Validation schemas ───────────────────────────────────────────────────────

const hexOrOklchRegex =
  /^(#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})|oklch\(\s*[\d.]+%?\s+[\d.]+\s+[\d.]+\s*\))$/;

/**
 * Validates that an oklch chroma value (C) is within displayable gamut.
 * C <= 0.37 covers the P3 gamut boundary for most hues.
 */
function validateChroma(color: string | null): boolean {
  if (!color) return true;
  const m = color.match(/oklch\(\s*[\d.]+%?\s+([\d.]+)\s+/i);
  if (!m) return true; // Not oklch — hex is always valid
  const c = parseFloat(m[1] ?? "0");
  return c <= 0.37;
}

const accentColorSchema = z
  .string()
  .regex(hexOrOklchRegex, "Must be a valid hex (#rrggbb) or oklch() color")
  .refine(
    validateChroma,
    "oklch chroma (C) must be ≤ 0.37 (displayable P3 gamut)",
  )
  .nullable();

const updateBrandingSchema = z.object({
  brandName: z
    .string()
    .max(50, "Brand name must be 50 characters or less")
    .nullable(),
  accentColor: accentColorSchema,
  accentColorDark: accentColorSchema,
  poweredByHidden: z.boolean(),
  customEmailFromName: z.string().max(100).nullable(),
});

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const logoExtensions = {
  "image/png": "png",
  "image/svg+xml": "svg",
  "image/webp": "webp",
} as const;
const faviconExtensions = {
  "image/x-icon": "ico",
  "image/png": "png",
  "image/svg+xml": "svg",
} as const;
const imageType = z.enum([
  "image/png",
  "image/svg+xml",
  "image/webp",
  "image/x-icon",
]);
const BUCKET = "org-assets";
const logoVariantSchema = z.enum(["logo", "logoMark", "favicon"]);
const logoColumns = {
  logo: "logoUrl",
  logoMark: "logoMarkUrl",
  favicon: "faviconUrl",
} as const;

async function replaceLogo(
  ctx: { orgId: string; userId: string },
  column: (typeof logoColumns)[keyof typeof logoColumns],
  nextUrl: string | null,
) {
  return withSystemRLS(async (tx) => {
    const scope = and(
      eq(organizations.id, ctx.orgId),
      exists(
        tx
          .select({ id: orgMemberships.userId })
          .from(orgMemberships)
          .where(
            and(
              eq(orgMemberships.orgId, ctx.orgId),
              eq(orgMemberships.userId, ctx.userId),
              inArray(orgMemberships.role, ["owner", "admin"]),
            ),
          ),
      ),
    );
    const [previous] = await tx
      .select({ url: organizations[column] })
      .from(organizations)
      .where(scope)
      .for("update");
    if (!previous) throw new Error("Organization not found.");
    const [updated] = await tx
      .update(organizations)
      .set({ [column]: nextUrl, updatedAt: new Date() })
      .where(scope)
      .returning({ id: organizations.id });
    if (!updated) throw new Error("Could not save logo.");
    return previous.url;
  });
}

// ─── Update branding settings ─────────────────────────────────────────────────

/** Save the active organization’s branding. */
export async function updateBrandingAction(formData: FormData) {
  const ctx = await getSessionContext();
  if (ctx?.role !== "owner" && ctx?.role !== "admin") {
    return { success: false, error: "Unauthorized" };
  }

  const raw = {
    brandName: formData.get("brandName") as string | null,
    accentColor: formData.get("accentColor") as string | null,
    accentColorDark: formData.get("accentColorDark") as string | null,
    poweredByHidden: formData.get("poweredByHidden") === "true",
    customEmailFromName: formData.get("customEmailFromName") as string | null,
  };

  const parsed = updateBrandingSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message };
  }

  const data = parsed.data;

  await updateOrganizationSettings(ctx, {
    brandName: data.brandName || null,
    accentColor: data.accentColor || null,
    accentColorDark: data.accentColorDark || null,
    poweredByHidden: data.poweredByHidden,
    customEmailFromName: data.customEmailFromName || null,
  });

  revalidatePath("/settings/branding");
  return { success: true };
}

// ─── Upload logo / logo mark ──────────────────────────────────────────────────

/** Upload a logo for the active organization and save its URL. */
export async function uploadLogoAction(
  formData: FormData,
  variant: "logo" | "logoMark" | "favicon" = "logo",
) {
  const ctx = await getSessionContext();
  if (ctx?.role !== "owner" && ctx?.role !== "admin") {
    return { success: false, error: "Unauthorized" };
  }
  if (!logoVariantSchema.safeParse(variant).success) {
    return { success: false, error: "Invalid logo variant." };
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "No file provided." };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { success: false, error: "File must be 5MB or less." };
  }

  const extensions: Partial<Record<z.infer<typeof imageType>, string>> =
    variant === "favicon" ? faviconExtensions : logoExtensions;
  const type = imageType.safeParse(file.type);
  const extension = type.success ? extensions[type.data] : undefined;
  if (!type.success || !extension) {
    return {
      success: false,
      error: `Unsupported file type. Allowed: ${Object.keys(extensions).join(", ")}`,
    };
  }

  let fileBuffer = Buffer.from(await file.arrayBuffer());
  if (type.data === "image/svg+xml") {
    const sanitized = sanitizeSvg(fileBuffer);
    if (!sanitized) return { success: false, error: "Invalid SVG file." };
    fileBuffer = Buffer.from(sanitized);
  } else if (!hasImageSignature(fileBuffer, type.data)) {
    return {
      success: false,
      error: "Image contents do not match the file type.",
    };
  }

  const prefix = `${ctx.orgId}/`;
  const path = `${prefix}${variant}-${randomUUID()}.${extension}`;
  let publicUrl: string | null = null;
  try {
    const bucket = (await createClient()).storage.from(BUCKET);
    publicUrl = bucket.getPublicUrl(path).data.publicUrl;
    const { error } = await bucket.upload(path, fileBuffer, {
      contentType: file.type,
      upsert: false,
    });
    if (error) throw error;
  } catch (error) {
    console.error("[uploadLogoAction] Image upload failed:", error);
    await cleanupOrgAsset(publicUrl, prefix);
    return {
      success: false,
      error: "Failed to upload the image. Please try again.",
    };
  }

  let previous: string | null;
  try {
    previous = await replaceLogo(ctx, logoColumns[variant], publicUrl);
  } catch {
    await cleanupOrgAsset(publicUrl, prefix);
    return {
      success: false,
      error: "Failed to save the image. Please try again.",
    };
  }
  await cleanupOrgAsset(previous, prefix);

  revalidatePath("/settings/branding");
  return { success: true, url: publicUrl };
}

// ─── Remove logo ─────────────────────────────────────────────────────────────

/** Clear the selected logo for the active organization. */
export async function removeLogoAction(
  variant: "logo" | "logoMark" | "favicon",
) {
  const ctx = await getSessionContext();
  if (ctx?.role !== "owner" && ctx?.role !== "admin") {
    return { success: false, error: "Unauthorized" };
  }

  if (!logoVariantSchema.safeParse(variant).success) {
    return { success: false, error: "Invalid logo variant." };
  }
  let previous: string | null;
  try {
    previous = await replaceLogo(ctx, logoColumns[variant], null);
  } catch {
    return {
      success: false,
      error: "Failed to remove the image. Please try again.",
    };
  }
  await cleanupOrgAsset(previous, `${ctx.orgId}/`);

  revalidatePath("/settings/branding");
  return { success: true };
}

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const icoSignature = Buffer.from([0, 0, 1, 0]);

function hasImageSignature(
  buffer: Buffer,
  type: Exclude<z.infer<typeof imageType>, "image/svg+xml">,
): boolean {
  switch (type) {
    case "image/png":
      return buffer.subarray(0, 8).equals(pngSignature);
    case "image/webp":
      return (
        buffer.length >= 16 &&
        buffer.toString("latin1", 0, 4) === "RIFF" &&
        buffer.toString("latin1", 8, 12) === "WEBP" &&
        ["VP8 ", "VP8L", "VP8X"].includes(buffer.toString("latin1", 12, 16))
      );
    case "image/x-icon":
      return (
        buffer.length >= 6 &&
        buffer.subarray(0, 4).equals(icoSignature) &&
        buffer.readUInt16LE(4) > 0
      );
  }
}

function isRelativeSvgLink(value: string): boolean {
  const url = value.trim();
  return (
    Boolean(url) &&
    !url.startsWith("//") &&
    !/^[a-z][a-z\d+.-]*:|[\\\p{Cc}]/iu.test(url)
  );
}

function sanitizeSvg(bytes: Buffer): string | null {
  try {
    const fragment = DOMPurify.sanitize(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      {
        USE_PROFILES: { svg: true, svgFilters: false },
        FORBID_TAGS: [
          "script",
          "foreignObject",
          "style",
          "animate",
          "animateColor",
          "animateMotion",
          "animateTransform",
          "filter",
          "set",
          "use",
        ],
        FORBID_ATTR: ["style", "xml:base"],
        RETURN_DOM_FRAGMENT: true,
      },
    );
    const root = fragment?.firstElementChild;
    if (
      !root ||
      fragment.childElementCount !== 1 ||
      root.localName !== "svg" ||
      root.namespaceURI !== "http://www.w3.org/2000/svg" ||
      !root.querySelector(
        "circle, ellipse, image, line, path, polygon, polyline, rect, text",
      )
    ) {
      return null;
    }

    for (const element of [root, ...root.querySelectorAll("*")]) {
      for (const name of ["href", "xlink:href"]) {
        const value = element.getAttribute(name);
        if (value !== null && !isRelativeSvgLink(value))
          element.removeAttribute(name);
      }
    }

    // XML serialization supplies the namespaces required by a standalone SVG.
    const xmlDocument = root.ownerDocument.implementation.createDocument(
      null,
      null,
    );
    return xmlDocument.importNode(root, true).outerHTML;
  } catch {
    return null;
  }
}
