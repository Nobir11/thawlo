import type { NextConfig } from "next";

/**
 * Default: full server build for Vercel (API routes included).
 * NEXT_PUBLIC_STATIC_EXPORT=1: static export for GitHub Pages
 * (basePath /thawlo). Pages cannot run /api routes, so the demo
 * falls back to in-browser deterministic diagnosis, labelled demo mode.
 * The Pages workflow moves app/api aside for that build only.
 */
const staticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(staticExport
    ? {
        output: "export" as const,
        basePath: "/thawlo",
        assetPrefix: "/thawlo/",
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
  async headers() {
    if (staticExport) return [];
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
