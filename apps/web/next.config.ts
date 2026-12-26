import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["1b99-102-215-79-205.ngrok-free.app"],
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
