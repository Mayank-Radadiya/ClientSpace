import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createShortLivedSignedUrl,
  parseLegacySupabaseUrl,
  privateObject,
  resolvePrivateDocument,
} from "./private-documents";

const mocks = vi.hoisted(() => ({ from: vi.fn(), createSignedUrl: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: mocks.from } }),
}));

const origin = "https://workspace.example.test";
const legacy = `${origin}/storage/v1/object/public/invoices-pdf`;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("private object references", () => {
  it("resolves a legacy URL using its actual bucket and decodes its object key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", origin);
    expect(
      resolvePrivateDocument(
        "invoices-pdf",
        `${legacy}/org/invoice/Invoice%20.pdf`,
        "org",
        "invoice",
      ),
    ).toEqual({ bucket: "invoices-pdf", key: "org/invoice/Invoice .pdf" });
    expect(
      resolvePrivateDocument(
        "invoices-pdf",
        "other-org/invoice/invoice.pdf",
        "org",
        "invoice",
      ),
    ).toBeNull();
    expect(
      resolvePrivateDocument(
        "invoices-pdf",
        "org/another-invoice/invoice.pdf",
        "org",
        "invoice",
      ),
    ).toBeNull();
  });

  it.each([
    `${legacy}/org/../invoice.pdf`,
    `${legacy}/org/%2e%2E/invoice.pdf`,
    `${legacy}/org/%252e%252e/invoice.pdf`,
    `${legacy}/org/prefix%2finvoice.pdf`,
    `${legacy}/org/prefix%5cinvoice.pdf`,
    `${legacy}/org/invoice.pdf?token=abc`,
    `${origin}.invalid/storage/v1/object/public/invoices-pdf/org/invoice.pdf`,
    `${origin}/storage/v1/object/public/project-files/org/invoice.pdf`,
  ])("rejects an unsafe legacy reference %s", (value) => {
    expect(parseLegacySupabaseUrl(value, "invoices-pdf", origin)).toBeNull();
  });

  it.each([
    "../invoice.pdf",
    "/invoice.pdf",
    "org//invoice.pdf",
    "invoices-pdf/org/invoice.pdf",
    `${legacy}/invoice.pdf`,
  ])("rejects unsafe project asset keys %s", (key) =>
    expect(privateObject("project-files", key)).toBeNull(),
  );

  it("signs the intended bucket and caps each lifetime", async () => {
    mocks.from.mockReturnValue({ createSignedUrl: mocks.createSignedUrl });
    mocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.example.test" },
      error: null,
    });

    for (const [bucket, maximum] of [
      ["invoices-pdf", 300],
      ["contracts-pdf", 300],
      ["signatures", 300],
      ["project-files", 3600],
    ] as const) {
      expect(
        await createShortLivedSignedUrl({
          bucket,
          key: "org/document/file",
          expiresInSeconds: 86_400,
        }),
      ).toBe("https://signed.example.test");
      expect(mocks.from).toHaveBeenLastCalledWith(bucket);
      expect(mocks.createSignedUrl).toHaveBeenLastCalledWith(
        "org/document/file",
        maximum,
        { download: undefined },
      );
    }

    expect(
      await createShortLivedSignedUrl({
        bucket: "project-files",
        key: "../unsafe",
        expiresInSeconds: 3600,
      }),
    ).toBeNull();
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(4);
  });
});
