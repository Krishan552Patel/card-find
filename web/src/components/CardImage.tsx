"use client";

import Image from "next/image";
import { useState } from "react";

// Must stay in sync with images.remotePatterns in next.config.ts — a host
// listed there but missing here is served unoptimized (full-size original),
// and a host here but not there throws at render.
const OPTIMIZED_IMAGE_HOSTS = new Set([
  "cards.scryfall.io",
  "assets.tcgdex.net",
  "storage.googleapis.com",
  "cmsassets.rgpub.io",
  "images.rifthunt.com",
  "legendstory-production-s3-public.s3.amazonaws.com",
]);

function canUseNextImageOptimizer(src: string) {
  if (src.startsWith("/")) return true;

  try {
    const url = new URL(src);
    return url.protocol === "https:" && OPTIMIZED_IMAGE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

// Riftbound art is served by Sanity, which resizes and re-encodes for free via
// query params. The stored URLs are PNGs at ~744x1039 and ~800 KB; asking for
// webp at the size we actually render returns ~39 KB for the same on-screen
// resolution. Worth doing because Vercel's optimizer is switched off
// (images.unoptimized in next.config.ts), so whatever URL we emit is what the
// browser downloads.
//
// Deliberately Sanity-only. The other hosts were measured too:
//   cards.scryfall.io       116 KB jpeg @488x680 — already right-sized
//   legendstory /large/      45 KB webp @546x763 — already right-sized
// Their smaller variants (146x204 and 180x252) are too small for a 250px slot
// on a 2x screen, so switching to them would trade visible sharpness for bytes.
// storage.googleapis.com serves 2 MB PNGs and supports no resizing at all —
// that one needs re-encoded thumbnails, not a URL rewrite.
const SANITY_IMAGE_HOST = "cmsassets.rgpub.io";

// RiftHunt serves three fixed variants instead of query-param resizing:
//   small  200x279   ~14 KB
//   normal 480x670   ~49 KB
//   large  744x1039  ~104 KB
// Pick by rendered width so a 24-card grid stays light (normal, ~1.9x density
// in a 250px slot) while the single hero image gets full fidelity. The path is
// /cards/<variant>/front/<set>/<number>/<slug>.webp; if it ever stops matching
// that shape the src passes through untouched rather than 404ing.
const RIFTHUNT_IMAGE_HOST = "images.rifthunt.com";

function riftHuntVariantSrc(src: string, width: number): string {
  const variant = width <= 200 ? "small" : width <= 250 ? "normal" : "large";
  return src.replace(
    /(\/cards\/)(small|normal|large)(\/)/,
    (match, before, current, after) => (current === variant ? match : `${before}${variant}${after}`),
  );
}

export function cdnResizedSrc(src: string, width: number): string {
  if (src.includes(RIFTHUNT_IMAGE_HOST)) {
    try {
      if (new URL(src).hostname === RIFTHUNT_IMAGE_HOST) {
        return riftHuntVariantSrc(src, width);
      }
    } catch {
      return src;
    }
  }

  if (!src.includes(SANITY_IMAGE_HOST)) return src;

  try {
    const url = new URL(src);
    if (url.hostname !== SANITY_IMAGE_HOST) return src;

    // Request 2x the CSS width so the image stays sharp on retina/mobile.
    // Sanity clamps to the original dimensions, so this can never upscale.
    url.searchParams.set("w", String(Math.round(width * 2)));
    url.searchParams.set("fm", "webp");
    url.searchParams.set("q", "80");
    return url.toString();
  } catch {
    return src;
  }
}

// Grid tiles size the image with classes (`w-full`, often `aspect-[5/7]`).
// Fixed pixel width/height on the placeholder overrode them, so a "No Image"
// tile came out a different height from its neighbours and, in narrow
// columns, wider than the tile. Keep the classes in charge when they set the
// width and only supply the card's aspect ratio.
export function placeholderStyle(className: string, width: number, height: number): React.CSSProperties {
  if (/(^|\s)w-full(\s|$)/.test(className)) return { aspectRatio: `${width} / ${height}` };
  return { width, height };
}

export default function CardImage({
  src,
  alt,
  width = 300,
  height = 420,
  className = "",
  priority = false,
  sizes,
}: {
  src: string | null;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  // Use this only for the single largest above-the-fold image.
  priority?: boolean;
  sizes?: string;
}) {
  // A src that 404s/403s (TCGdex "30th" promos, some legendstory foils) used
  // to leave the browser's broken-image icon and raw alt text in the tile.
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center rounded-lg border border-border-default bg-inset text-text-muted ${className}`}
        style={placeholderStyle(className, width, height)}
      >
        <span className="font-mono text-[11px]">No Image</span>
      </div>
    );
  }

  return (
    <Image
      onError={() => setFailed(true)}
      src={cdnResizedSrc(src, width)}
      alt={alt}
      width={width}
      height={height}
      className={`rounded-lg ${className}`}
      sizes={sizes}
      quality={priority ? 85 : 72}
      decoding="async"
      unoptimized={!canUseNextImageOptimizer(src)}
      {...(priority ? { priority: true } : { loading: "lazy" as const })}
    />
  );
}
