import type { NextConfig } from "next";

// @next/bundle-analyzer setup:
// To analyze the production bundle, install the package and wrap the config:
//
//   npm install --save-dev @next/bundle-analyzer
//
// Then update this file:
//   import withBundleAnalyzer from "@next/bundle-analyzer";
//   const withAnalyzer = withBundleAnalyzer({ enabled: process.env.ANALYZE === "true" });
//   export default withAnalyzer(nextConfig);
//
// Run analysis with:  ANALYZE=true npm run build

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@zenagent/shared"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default nextConfig;
