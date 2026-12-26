import { expect, it } from "vitest";
import { annotationSchema, replySchema } from "./types";

const reply = {
  id: "reply",
  body: "Feedback",
  parentId: "pin",
  createdAt: "2026-12-26T12:00:00.000Z",
  resolved: false,
  author: {
    id: "author",
    name: "Reviewer",
    email: "reviewer@example.test",
    avatarUrl: null,
    role: "client",
  },
};

const metadata = { x: 0, y: 100, page: 1, resolved: false, pinNumber: 1 };
const annotation = { ...reply, parentId: null, metadata, replies: [reply] };

it.each(["not-a-date", "December 26, 2026", "2026-02-30T12:00:00Z"])(
  "rejects a malformed annotation or reply timestamp (%s)",
  (createdAt) => {
    expect(
      annotationSchema.safeParse({ ...annotation, createdAt }).success,
    ).toBe(false);
    expect(replySchema.safeParse({ ...reply, createdAt }).success).toBe(false);
  },
);

it.each([
  { x: -0.1 },
  { x: 100.1 },
  { y: -1 },
  { y: 101 },
  { y: Infinity },
  { page: -1 },
  { page: 1.5 },
  { page: 0 },
  { pinNumber: -1 },
  { pinNumber: 1.5 },
  { pinNumber: 0 },
])("rejects invalid annotation metadata %j", (invalid) => {
  expect(
    annotationSchema.safeParse({
      ...annotation,
      metadata: { ...metadata, ...invalid },
    }).success,
  ).toBe(false);
});

it("bounds comment and author text", () => {
  expect(
    replySchema.safeParse({ ...reply, body: "x".repeat(16_385) }).success,
  ).toBe(false);
  expect(
    replySchema.safeParse({
      ...reply,
      author: { ...reply.author, name: "x".repeat(256) },
    }).success,
  ).toBe(false);
});

it("accepts image pins and timestamps returned by the server", () => {
  expect(
    annotationSchema.safeParse({
      ...annotation,
      createdAt: new Date("2026-12-26T12:00:00Z"),
      metadata: { ...metadata, page: null },
    }).success,
  ).toBe(true);
});
