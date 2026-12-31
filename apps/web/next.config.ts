import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // In production the browser calls /api on the web app's own address, so the
  // sign-in cookie is not treated as third-party.
  async rewrites() {
    const target = process.env.API_PROXY_TARGET;
    return target ? [{ source: "/api/:path*", destination: `${target}/api/:path*` }] : [];
  },
  allowedDevOrigins: ["a941-102-215-79-205.ngrok-free.app"],
  cacheComponents: true,
  partialPrefetching: true,

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
