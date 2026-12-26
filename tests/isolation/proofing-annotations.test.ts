import { become, resetRuntime } from "./runtime";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { commentsRouter } from "@/features/comments/server/router";
import { ThreadSidePanel } from "@/features/portal/proofing/AnnotationPopover";
import { annotationSchema } from "@/features/portal/proofing/types";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import { a, dualMember, emailFor, seedIsolationFixtures } from "./fixtures";

const replyId = "10000000-0000-4000-8000-000000000501";
const caller = commentsRouter.createCaller({
  orgId: a.id,
  userId: a.owner,
  role: "owner",
  availableOrgs: [],
});

describe.skipIf(!hasPostgres18)("authorized proofing annotation reads", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
    await sql`INSERT INTO comments (id, org_id, project_id, asset_id, author_id, parent_id, body)
      VALUES (${replyId}, ${a.id}, ${a.project}, ${a.asset}, ${a.owner}, ${a.comment}, 'Reply on the proof')`;
  }, 30_000);

  beforeEach(resetRuntime);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(stopIsolationDatabase);

  it.each([
    { relation: "annotation", viewerId: a.owner, hiddenAuthorId: dualMember },
    { relation: "reply", viewerId: dualMember, hiddenAuthorId: a.owner },
  ] as const)(
    "renders a thread when the $relation author's profile is hidden by RLS",
    async ({ relation, viewerId, hiddenAuthorId }) => {
      become(viewerId, a.id);
      const rows = await caller.getAnnotationsForAsset({ assetId: a.asset });

      expect(rows).toHaveLength(1);
      const annotation = annotationSchema.parse(rows[0]);
      expect(annotation.id).toBe(a.comment);
      expect(annotation.replies).toHaveLength(1);
      expect(annotation.replies[0]?.id).toBe(replyId);

      const hiddenAuthor =
        relation === "annotation"
          ? annotation.author
          : annotation.replies[0]?.author;
      const visibleAuthor =
        relation === "annotation"
          ? annotation.replies[0]?.author
          : annotation.author;
      expect(hiddenAuthor).toEqual({
        id: hiddenAuthorId,
        name: "Unknown author",
        email: "",
        avatarUrl: null,
        role: null,
      });
      expect(visibleAuthor).toMatchObject({
        id: viewerId,
        email: emailFor(viewerId),
      });

      const html = renderToStaticMarkup(
        createElement(ThreadSidePanel, {
          annotation,
          onClose: () => {},
          onReply: async () => {},
          onResolve: async () => {},
          currentUserId: viewerId,
          currentUserRole: "owner",
          isAgency: true,
        }),
      );
      expect(html).toContain("Unknown author");
      expect(html).toContain("Reply on the proof");
      expect(html).not.toContain(emailFor(hiddenAuthorId));
    },
  );
});
