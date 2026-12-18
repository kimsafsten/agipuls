import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Builds a self-contained server that the Docker image can run.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
