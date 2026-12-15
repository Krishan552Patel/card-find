import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000";

// Only the top-level landing pages — we intentionally do NOT enumerate
// every card detail page here. With ~5k FAB printings + ~34k Magic cards
// + Riftbound, a full sitemap would invite Google to crawl every dynamic
// page and torch our Vercel budget.
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`,          lastModified: now, priority: 1.0 },
    { url: `${SITE_URL}/cards`,     lastModified: now, priority: 0.8 },
    { url: `${SITE_URL}/magic`,     lastModified: now, priority: 0.8 },
    { url: `${SITE_URL}/pokemon`,   lastModified: now, priority: 0.8 },
    { url: `${SITE_URL}/riftbound`, lastModified: now, priority: 0.8 },
    { url: `${SITE_URL}/trending`,  lastModified: now, priority: 0.7 },
    { url: `${SITE_URL}/games`,     lastModified: now, priority: 0.6 },
    { url: `${SITE_URL}/about`,     lastModified: now, priority: 0.5 },
    { url: `${SITE_URL}/privacy`,   lastModified: now, priority: 0.3 },
    { url: `${SITE_URL}/terms`,     lastModified: now, priority: 0.3 },
    { url: `${SITE_URL}/contact`,   lastModified: now, priority: 0.3 },
    { url: `${SITE_URL}/data-deletion`, lastModified: now, priority: 0.3 },
  ];
}
