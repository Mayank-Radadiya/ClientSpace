import { describe, expect, it, vi } from "vitest";
import { signProjectFile, signProjectFiles } from "./preview";

const storage = vi.hoisted(() => ({ sign: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: { from: () => ({ createSignedUrl: storage.sign }) },
  }),
}));

describe("private file previews", () => {
  it("distinguishes missing objects from storage outages", async () => {
    storage.sign.mockResolvedValueOnce({ error: { statusCode: "404" } });
    await expect(
      signProjectFile("org/project/missing.png"),
    ).resolves.toBeNull();
    storage.sign.mockResolvedValueOnce({ error: { statusCode: "503" } });
    await expect(
      signProjectFile("org/project/unavailable.png"),
    ).rejects.toThrow("Could not open file");
  });

  it("bounds concurrent signing and skips missing versions", async () => {
    let active = 0;
    let peak = 0;
    storage.sign.mockImplementation(async (key: string) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return { data: { signedUrl: key } };
    });
    const paths = [
      null,
      ...Array.from({ length: 100 }, (_, i) => `org/project/${i}.png`),
    ];
    const signed = await signProjectFiles(paths);
    expect(signed).toHaveLength(paths.length);
    expect(signed[0]).toBeNull();
    expect(signed[100]).toBe(paths[100]);
    expect(peak).toBeLessThanOrEqual(6);
  });
});
