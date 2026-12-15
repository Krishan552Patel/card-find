import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  images: {
    // Vercel image optimization is quota-exhausted (every /_next/image request
    // returns 402 OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED in production),
    // which broke every optimizer-routed card image. Serve originals directly —
    // all card sources are already CDN-hosted webp/png at sane sizes.
    // ponytail: re-enable (delete this flag) only if the plan gets Image
    // Optimization headroom; the config below is kept for that day.
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // CardImage requests quality 85 (priority hero image) / 72 (grids).
    // Next 16 only serves qualities listed here — an unlisted quality logs a
    // dev warning and the /_next/image optimizer rejects it with HTTP 400 in
    // production, so card images silently break if this drifts out of sync.
    qualities: [72, 75, 85],
    remotePatterns: [
      { protocol: "https", hostname: "cards.scryfall.io" },
      { protocol: "https", hostname: "assets.tcgdex.net" },
      { protocol: "https", hostname: "storage.googleapis.com" },
      { protocol: "https", hostname: "cmsassets.rgpub.io" },
      // RiftHunt's own image CDN (replaced its Riot cmsassets URLs, 2026-10).
      { protocol: "https", hostname: "images.rifthunt.com" },
      // Newer FAB sets (OMN, SEA, …) ship legendstory CDN image URLs in the
      // the-fab-cube catalog instead of storage.googleapis.com.
      { protocol: "https", hostname: "legendstory-production-s3-public.s3.amazonaws.com" },
    ],
  },
  // Old per-game trending URLs. These used to be pages calling redirect(),
  // which prerendered to a 200 + client refresh; a config redirect is a real
  // 308 answered at the edge, with no function run.
  async redirects() {
    return ["magic", "pokemon", "riftbound"].map((game) => ({
      source: `/${game}/trending`,
      destination: `/trending?game=${game}`,
      permanent: true,
    }));
  },
  experimental: {
    // recharts ships a large barrel (`import { LineChart, ... } from "recharts"`)
    // that pulls in the whole library. Rewriting those to direct submodule
    // imports lets the bundler drop unused chart types from the (already
    // code-split, ssr:false) chart chunk. No-op for packages that can't be
    // optimized, so this is safe.
    optimizePackageImports: ["recharts"],
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // Source-map upload only runs when org/project/authToken are all present, so
  // local and CI builds without these secrets still succeed — runtime error
  // capture does not depend on the upload.
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
});
