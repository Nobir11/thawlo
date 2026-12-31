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
  experimental: { staleTimes: { dynamic: 30, static: 180 } },
  poweredByHeader: false, compress: true,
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
      { source: "/_next/static/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/(favicon.svg|thawlo-logo.webp|thawlo-logo.png)", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self' https://*.gumroad.com; frame-ancestors 'none'" },
          { key: "Access-Control-Allow-Origin", value: "https://thawlo.vercel.app" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
