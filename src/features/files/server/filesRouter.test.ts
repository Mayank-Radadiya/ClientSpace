import { expect, it, vi } from "vitest";
import { filesRouter } from "./filesRouter";

const { signedUrl, row } = vi.hoisted(() => ({
  signedUrl: vi.fn(),
  row: vi.fn(),
}));
vi.mock("@/lib/trpc/init", async () => {
  const { initTRPC } = await import("@trpc/server");
  const trpc = initTRPC
    .context<{ orgId: string; userId: string; role: "owner" }>()
    .create();
  return {
    createTRPCRouter: trpc.router,
    protectedProcedure: trpc.procedure,
    rateLimitedProcedure: trpc.procedure,
  };
});
vi.mock("./queries", () => ({}));
vi.mock("./mutations", () => ({}));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: async (_ctx: unknown, operation: (tx: unknown) => unknown) =>
    operation({
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => ({ limit: async () => [row()] }),
          }),
        }),
      }),
    }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/storage/private-documents", () => ({
  createShortLivedSignedUrl: signedUrl,
  PROJECT_ASSET_TTL_SECONDS: 60,
}));

it.each([
  ["image/png", "Design 1.png", "Design_1.png"],
  ["image/svg+xml", "Design.svg", true],
])(
  "signs downloads using the recorded name and MIME type (%s)",
  async (type, name, download) => {
    const storagePath = "org/project/files/object";
    row.mockReturnValue({ type, name, storagePath });
    signedUrl.mockResolvedValue("https://storage.example.test/signed");
    const caller = filesRouter.createCaller({
      orgId: "org",
      userId: "user",
      role: "owner",
      availableOrgs: [],
    });
    await expect(
      caller.getSignedDownloadUrl({ storagePath, fileName: "request.png" }),
    ).resolves.toEqual({
      url: "https://storage.example.test/signed",
    });
    expect(signedUrl).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: storagePath, download }),
      {},
    );
  },
);
