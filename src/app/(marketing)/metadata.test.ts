import { afterEach, expect, it, vi } from "vitest";
import { generateMetadata as rootMetadata } from "../layout";
import { generateMetadata as marketingMetadata } from "./layout";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "--sans" }),
  Geist_Mono: () => ({ variable: "--mono" }),
}));
vi.mock("../globals.css", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: async () => null }));
vi.mock("@/provider/Provider", () => ({ default: () => null }));
vi.mock("@/trpc/provider", () => ({ TRPCProvider: () => null }));
vi.mock("@/components/landing/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/landing/Footer", () => ({ Footer: () => null }));

afterEach(() => vi.unstubAllEnvs());

it.each(["production", "preview", "development", undefined])(
  "keeps root routes private and allows marketing indexing only on Vercel production (%s)",
  async (environment) => {
    vi.stubEnv("VERCEL_ENV", environment);
    const root = await rootMetadata();
    const resolvedMarketing = { ...root, ...marketingMetadata() };
    expect(root.robots).toEqual({ index: false, follow: false });
    expect(resolvedMarketing.robots).toEqual({
      index: environment === "production",
      follow: environment === "production",
    });
  },
);
