import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@pp/core", "@pp/ui-tokens"],
  experimental: {
    // Photos are resized in the browser first (about 300 KB each); this leaves room
    // for a batch of six plus a license PDF.
    serverActions: { bodySizeLimit: "12mb" },
  },
  images: {
    remotePatterns: [
      // Supabase Storage public buckets (portfolio, avatars, reviews).
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
};

export default nextConfig;
