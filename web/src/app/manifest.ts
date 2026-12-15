import type { MetadataRoute } from "next";

// Served by Next at /manifest.webmanifest. Makes the site installable as a PWA.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Card Find",
    short_name: "Card Find",
    description:
      "Browse TCG card libraries and compare prices across Canadian retailers — Flesh & Blood, Magic, and Riftbound.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090f",
    theme_color: "#09090f",
    icons: [
      // Uses the existing app favicon. Swap in 192×192 and 512×512 PNGs later
      // for richer install icons / splash screens.
      { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
    ],
  };
}
