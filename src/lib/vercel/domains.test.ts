import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addDomainToVercel } from "./domains";

const fetch = vi.fn();
const hostname = "portal.agency.test";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("VERCEL_API_TOKEN", "fixture");
  vi.stubEnv("VERCEL_PROJECT_ID", "project-current");
  vi.stubEnv("VERCEL_TEAM_ID", "team-current");
  fetch.mockResolvedValueOnce(new Response(null, { status: 409 }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("accepts a conflict when the domain is already attached to this Vercel project", async () => {
  fetch.mockResolvedValueOnce(
    Response.json({ name: hostname, projectId: "project-current" }),
  );
  await expect(addDomainToVercel(hostname)).resolves.toEqual({
    success: true,
    created: false,
  });
  expect(fetch).toHaveBeenLastCalledWith(
    `https://api.vercel.com/v9/projects/project-current/domains/${hostname}?teamId=team-current`,
    expect.objectContaining({ method: "GET", cache: "no-store" }),
  );
});

it.each([
  () => new Response(null, { status: 404 }),
  () => Response.json({ name: hostname, projectId: "other-project" }),
])(
  "rejects a conflict when this project cannot confirm the attachment",
  async (response) => {
    fetch.mockResolvedValueOnce(response());
    await expect(addDomainToVercel(hostname)).resolves.toMatchObject({
      success: false,
      conflict: true,
    });
  },
);
