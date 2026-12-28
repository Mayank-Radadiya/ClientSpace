import type { NextConfig } from "next";
import { buildContentSecurityPolicy } from "./src/lib/security/csp";

const nextConfig: NextConfig = {
  // Keep Next's dev server from rewriting the repository's agent instructions.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    optimizePackageImports: [
      "lucide-react",
      "date-fns",
      "recharts",
      "@base-ui/react",
    ],
  },
  async headers() {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Content-Security-Policy",
        value: buildContentSecurityPolicy(
          process.env.NODE_ENV,
          process.env.NEXT_PUBLIC_SUPABASE_URL,
        ),
      },
    ];

    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        source: "/csat/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
