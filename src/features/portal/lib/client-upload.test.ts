// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { uploadClientFile } from "./client-upload";

const mocks = vi.hoisted(() => ({ issue: vi.fn(), finalize: vi.fn() }));
vi.mock("@/features/files/server/actions", () => ({
  getUploadToken: mocks.issue,
  createFileVersion: mocks.finalize,
}));
afterEach(() => vi.unstubAllGlobals());

it("retries finalization without sending a second PUT", async () => {
  const file = new File(["hello"], "hello.txt", { type: "text/plain" });
  const scope = { projectId: "project", folderId: "folder" };
  const row = { id: "upload", file };
  const upload = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", upload);
  mocks.issue.mockResolvedValue({
    data: {
      signedUrl: "/signed",
      storagePath: "object",
      pendingAssetName: "hello.txt",
    },
  });
  mocks.finalize
    .mockRejectedValueOnce(new Error("connection dropped"))
    .mockResolvedValueOnce({ success: true });
  const failed = await uploadClientFile(scope, row);
  expect(failed).toMatchObject({
    stored: { storagePath: "object" },
    error: expect.any(String),
  });
  expect(await uploadClientFile(scope, failed!)).toBeNull();
  expect(upload).toHaveBeenCalledTimes(1);
  expect(mocks.finalize).toHaveBeenCalledTimes(2);
});
