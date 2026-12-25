import type { NextConfig } from "next";

const config: NextConfig = {
  // The library renders with the full React, but Server Components are bundled with a subset that has no context.
  serverExternalPackages: ["react-pure-db"],
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } },
  },
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    serverActions: { bodySizeLimit: "20mb" },
  },
};

export default config;
