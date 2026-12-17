import path from "node:path";
import type { NextConfig } from "next";

const root = path.resolve(import.meta.dirname, "..");

const config: NextConfig = {
  transpilePackages: ["@devengine/core", "@devengine/contracts", "@devengine/storefront-ui"],
  turbopack: { root },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  agentRules: false, // no AGENTS.md written into this folder by "next dev"
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "x-content-type-options", value: "nosniff" }, { key: "x-frame-options", value: "SAMEORIGIN" }, { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
      { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=()" },
    ],
  }],
};
export default config;
