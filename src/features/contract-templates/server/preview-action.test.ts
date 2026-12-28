import { beforeEach, expect, it, vi } from "vitest";
import { previewTemplateSource } from "./preview-action";

const { context, preview } = vi.hoisted(() => ({
  context: vi.fn(),
  preview: vi.fn(),
}));
vi.mock("@/lib/trpc/init", () => ({ createTRPCContext: context }));
vi.mock("./router", () => ({
  contractTemplatesRouter: { createCaller: () => ({ preview }) },
}));

beforeEach(() => {
  vi.resetAllMocks();
  context.mockResolvedValue({});
});

it("returns a successful empty preview", async () => {
  const data = { html: "", warnings: [] };
  preview.mockResolvedValue(data);
  await expect(previewTemplateSource({ bodyHtml: "" })).resolves.toEqual({
    status: "ready",
    data,
  });
});

it("reports invalid source and an unavailable session explicitly", async () => {
  await expect(previewTemplateSource({ bodyHtml: 123 })).resolves.toEqual({
    status: "invalid",
  });
  context.mockResolvedValue(null);
  await expect(previewTemplateSource({ bodyHtml: "" })).resolves.toEqual({
    status: "unauthorized",
  });
  expect(preview).not.toHaveBeenCalled();
});

it("reports a caller failure without exposing provider details", async () => {
  preview.mockRejectedValue(new Error("private database details"));
  await expect(
    previewTemplateSource({ bodyHtml: "<p>Draft</p>" }),
  ).resolves.toEqual({
    status: "unavailable",
  });
});
