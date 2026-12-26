import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SurveyPage from "@/app/(public)/csat/[token]/page";
import SharePage from "@/app/(public)/share/[token]/page";

const mocks = vi.hoisted(() => ({ survey: vi.fn(), share: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/features/csat/server/public-survey", () => ({
  getSurveyStatus: mocks.survey,
}));
vi.mock("@/features/share-links/server/public-share", () => ({
  readShare: mocks.share,
}));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
});
afterEach(() => vi.unstubAllEnvs());
it("shows survey unavailability without querying protected data when production Redis is missing", async () => {
  const html = renderToStaticMarkup(
    await SurveyPage({ params: Promise.resolve({ token: "invalid-token" }) }),
  );
  expect(html).toContain("Survey unavailable");
  expect(mocks.survey).not.toHaveBeenCalled();
});
it("shows share unavailability without querying protected data when production Redis is missing", async () => {
  const html = renderToStaticMarkup(
    await SharePage({ params: Promise.resolve({ token: "invalid-token" }) }),
  );
  expect(html).toContain("Share link unavailable");
  expect(mocks.share).not.toHaveBeenCalled();
});
