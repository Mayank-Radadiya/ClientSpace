import { describe, expect, it, vi } from "vitest";
import type { TransactionScope } from "@/db/rls";
import { loadProofAnnotations } from "./annotations";

describe("proof annotation projection", () => {
  it("batches assets, keeps resolved threads and tolerates RLS-hidden root/reply authors", async () => {
    const row = {
      id: "pin",
      assetId: "asset-1",
      authorId: "hidden-root",
      author: null,
      resolved: true,
      metadata: { pinNumber: 2 },
      replies: [
        {
          id: "reply",
          assetId: "asset-1",
          authorId: "hidden-reply",
          author: null,
        },
      ],
    };
    const comments = vi.fn().mockResolvedValue([row]);
    const memberships = vi.fn().mockResolvedValue([]);
    const tx = {
      query: {
        comments: { findMany: comments },
        orgMemberships: { findMany: memberships },
      },
    } as unknown as TransactionScope;
    const result = await loadProofAnnotations(
      tx,
      "org",
      Array.from({ length: 100 }, (_, i) => `asset-${i + 1}`),
    );
    expect(comments).toHaveBeenCalledTimes(1);
    expect(memberships).toHaveBeenCalledTimes(1);
    expect(result.get("asset-1")).toMatchObject([
      {
        resolved: true,
        author: {
          id: "hidden-root",
          name: "Unknown author",
          avatarUrl: null,
          email: "",
        },
        replies: [{ author: { id: "hidden-reply", name: "Unknown author" } }],
      },
    ]);
    expect(result.has("asset-2")).toBe(false);
  });
});
