import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/cards",
          "/magic",
          "/pokemon",
          "/riftbound",
          "/trending",
          "/games",
          "/privacy",
          "/terms",
          "/contact",
          "/data-deletion",
        ],
        // Disallow expensive surfaces, user data, and bot-trap query permutations.
        disallow: [
          "/api/",
          "/admin/",
          "/account/",
          "/watchlist",
          "/trade-binder",
          "/borrowing",
          "/deck-checkout",
          "/login",
          "/register",
          "/forgot-password",
          "/reset-password/",
          "/internal/",
          // Block crawling of filter-permutation URLs. Bots can otherwise
          // hit every combination of set/rarity/color/etc., each one a
          // dynamic page render.
          "/cards?*",
          "/magic?*",
          "/pokemon?*",
          "/riftbound?*",
          "/trending?*",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
