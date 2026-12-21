import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The API is on the same origin in production, but on another one locally and in CI. An empty
// value, as the Docker image gets without the build argument, also means the same origin.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5134";
const apiSource = apiUrl ? ` ${new URL(apiUrl).origin}` : "";

// Where a page may load from and send to. Next.js writes inline scripts into every page, and
// allowing them with a nonce would mean rendering each page per request, so 'unsafe-inline' it is.
// Only React in development needs eval.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${apiSource}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Sent with everything this server answers. The API sets its own in Program.cs.
const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // For a year the browser only uses HTTPS here. It ignores this over plain HTTP, as on localhost.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  // Builds a self-contained server that the Docker image can run.
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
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
