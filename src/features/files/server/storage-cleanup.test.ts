import { expect, it, vi } from "vitest";
import { cleanupUnreferencedObjects } from "./storage-cleanup";

const mocks = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ remove: mocks.remove }) },
  }),
}));

it("checks references again before retrying a missing storage response", async () => {
  mocks.remove
    .mockResolvedValueOnce({ error: new Error("timeout") })
    .mockResolvedValueOnce({ error: null });
  const retained = vi
    .fn()
    .mockResolvedValueOnce(new Set())
    .mockResolvedValueOnce(new Set(["org/project/keep"]));
  expect(
    await cleanupUnreferencedObjects(
      "project-files",
      ["org/project/candidate", "org/project/keep"],
      retained,
    ),
  ).toBe(true);
  expect(retained).toHaveBeenCalledTimes(2);
  expect(mocks.remove.mock.calls[1]).toEqual([["org/project/candidate"]]);
});

it("logs a replayable record when storage remains unavailable", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    mocks.remove.mockRejectedValue(new Error("storage unavailable"));
    expect(
      await cleanupUnreferencedObjects(
        "org-assets",
        ["org/logo.png"],
        async () => new Set(),
      ),
    ).toBe(false);
    expect(log).toHaveBeenCalledWith("storage.cleanup_pending", {
      bucket: "org-assets",
      paths: ["org/logo.png"],
    });
  } finally {
    log.mockRestore();
  }
});
