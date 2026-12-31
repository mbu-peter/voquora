import type { NextConfig } from "next";

// Cache Components hangs on Cloudflare Workers, so that build turns it off.
const onCloudflare = process.env.DEPLOY_TARGET === "cloudflare";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["a941-102-215-79-205.ngrok-free.app"],
  cacheComponents: !onCloudflare,
  partialPrefetching: !onCloudflare,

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
