import { beforeEach, expect, it, vi } from "vitest";
import { uploadLogoAction, updateBrandingAction } from "./brandingActions";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  cleanup: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionContext: async () => ({
    orgId: "org",
    userId: "admin",
    role: "admin",
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: mocks.transaction,
}));
vi.mock("@/features/files/server/storage-cleanup", () => ({
  cleanupOrgAsset: mocks.cleanup,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        upload: mocks.upload,
        getPublicUrl: (path: string) => ({
          data: {
            publicUrl: `https://files.test/storage/v1/object/public/org-assets/${path}`,
          },
        }),
      }),
    },
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.upload.mockResolvedValue({ error: null });
});

const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

function upload(bytes: BlobPart, type: string, name = "brand.png") {
  const form = new FormData();
  form.set("file", new File([bytes], name, { type }));
  return uploadLogoAction(form);
}

it("cleans up only the previous logo after the replacement commits", async () => {
  const previous =
    "https://files.test/storage/v1/object/public/org-assets/org/logo-old.png";
  mocks.transaction.mockResolvedValue(previous);
  const form = new FormData();
  form.set("file", new File([png], "brand.png", { type: "image/png" }));
  const result = await uploadLogoAction(form);

  expect(result).toMatchObject({
    success: true,
    url: expect.stringContaining("/org/logo-"),
  });
  expect(mocks.cleanup).toHaveBeenCalledExactlyOnceWith(previous, "org/");
  expect(mocks.transaction).toHaveBeenCalledBefore(mocks.cleanup);
});

it("chooses the storage extension from validated image content", async () => {
  await expect(
    upload(png, "image/png", "artwork/brand.txt"),
  ).resolves.toMatchObject({
    success: true,
    url: expect.stringMatching(/\.png$/),
  });
});

it.each(["image/png", "image/webp", "image/x-icon"])(
  "rejects invalid %s bytes",
  async (type) => {
    const form = new FormData();
    form.set("file", new File(["plain text"], "image", { type }));
    await expect(
      uploadLogoAction(form, type === "image/x-icon" ? "favicon" : "logo"),
    ).resolves.toMatchObject({ success: false });
    expect(mocks.upload).not.toHaveBeenCalled();
  },
);

it.each([
  ['<svg/onload="fixture"><rect width="1" height="1"/></svg>', /onload/i],
  [
    '<svg><g><script type="text/plain">fixture</script></g><rect/></svg>',
    /<script/i,
  ],
  [
    "<svg><foreignObject><div>fixture</div></foreignObject><rect/></svg>",
    /foreignObject/i,
  ],
  ['<svg><image xlink:href="javascript:"/><rect/></svg>', /xlink:href/i],
  [
    '<svg><image href="https://example.invalid/image.png"/><rect/></svg>',
    /href/i,
  ],
  [
    '<svg><rect><animateTransform attributeName="transform"/></rect><use href="#shape"/></svg>',
    /animateTransform|<use/i,
  ],
  [
    '<svg><style>rect { fill: red }</style><rect style="fill:red"/></svg>',
    /style/i,
  ],
])(
  "strips forbidden SVG markup from the uploaded object",
  async (svg, forbidden) => {
    await expect(upload(svg, "image/svg+xml")).resolves.toMatchObject({
      success: true,
    });
    const body = mocks.upload.mock.calls[0]![1] as Buffer;
    expect(body.toString()).toContain("<rect");
    expect(body.toString()).not.toMatch(forbidden);
  },
);

it.each([
  '<svg><script type="text/plain">fixture</script></svg>',
  "<svg",
  "<svg><g/></svg>",
])("rejects invalid or empty SVG output", async (svg) => {
  await expect(upload(svg, "image/svg+xml")).resolves.toMatchObject({
    success: false,
  });
  expect(mocks.upload).not.toHaveBeenCalled();
});

it("reports a generic error when image storage rejects the upload", async () => {
  mocks.upload.mockResolvedValue({
    error: { message: "internal provider detail" },
  });
  await expect(upload(png, "image/png")).resolves.toEqual({
    success: false,
    error: "Failed to upload the image. Please try again.",
  });
});

it("validates dark-mode accent chroma before saving", async () => {
  const form = new FormData();
  form.set("accentColorDark", "oklch(50% 0.4 90)");
  await expect(updateBrandingAction(form)).resolves.toMatchObject({
    success: false,
    error: expect.stringContaining("chroma"),
  });
});

it("preserves relative SVG references and emits a standalone document", async () => {
  await expect(
    upload(
      '<svg><image href="./texture.png"/><path id="logo" d="M0 0L1 1"/></svg>',
      "image/svg+xml",
    ),
  ).resolves.toMatchObject({ success: true });
  const body = mocks.upload.mock.calls[0]![1] as Buffer;
  expect(body.toString()).toContain('<svg xmlns="http://www.w3.org/2000/svg">');
  expect(body.toString()).toContain('href="./texture.png"');
});
