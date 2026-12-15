import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import BuyClickTracker from "@/components/BuyClickTracker";
import Navbar from "@/components/Navbar";
import NavigationProgress from "@/components/NavigationProgress";
import PriceFreshnessStatus from "@/components/PriceFreshnessStatus";
import SessionProvider from "@/components/SessionProvider";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

// Neon Minimal type: Inter for body/UI, Space Grotesk for headings, numbers
// and prices, JetBrains Mono for small technical labels.
// Self-hosted (latin subset, variable weight) from ./fonts rather than
// next/font/google: the Google loader fetches at build time, and on 2026-12-12
// Google served a URL format Next 16.1.6 can't parse, failing every build.
const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  variable: "--font-space-grotesk",
  weight: "500 700",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  variable: "--font-jetbrains-mono",
  weight: "400 500",
  display: "swap",
});

// Matches --background in globals.css. Without it mobile browser chrome (the
// address bar on Android Chrome, the status area on installed PWAs) stays its
// default light grey above a near-black page.
export const viewport: Viewport = {
  themeColor: "#09090f",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000"),
  title: {
    default: "Card Find",
    template: "%s · Card Find",
  },
  description:
    "Browse TCG card libraries and compare prices across Canadian retailers",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The font variable classes go on <html>, not <body>: globals.css maps
    // --font-sans/--font-mono/--font-display onto them at :root (the <html>
    // element), and a custom property that references a variable not yet
    // defined there computes to nothing. With the classes on <body>, body text
    // silently fell back to the system font instead of Inter.
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {/*
          Card images dominate every grid and load from per-game CDNs. Warming
          DNS + TCP + TLS to these origins before the first <img> request shaves
          the connection-setup latency (often 100-300ms on mobile) off the
          largest contentful image. preconnect handles the host a page actually
          uses; dns-prefetch is the cheap fallback for the others (an unused
          hint just costs an early DNS lookup, which is harmless).
            storage.googleapis.com — Flesh and Blood (the-fab-cube image_url)
            cards.scryfall.io      — Magic
            assets.tcgdex.net      — Pokémon
            cmsassets.rgpub.io     — Riftbound
        */}
        <link rel="preconnect" href="https://storage.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cards.scryfall.io" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://assets.tcgdex.net" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cmsassets.rgpub.io" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://storage.googleapis.com" />
        <link rel="dns-prefetch" href="https://cards.scryfall.io" />
        <link rel="dns-prefetch" href="https://assets.tcgdex.net" />
        <link rel="dns-prefetch" href="https://cmsassets.rgpub.io" />
      </head>
      <body className="antialiased">
        <SessionProvider>
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <Navbar />
          <main className="min-h-screen">{children}</main>
          <footer className="border-t border-border-default py-8 text-center text-sm text-gray-500">
            <p>
              FAB card data from{" "}
              <a
                href="https://github.com/the-fab-cube/flesh-and-blood-cards"
                className="text-gray-400 transition-colors hover:text-tint-teal"
                target="_blank"
                rel="noopener noreferrer"
              >
                the-fab-cube
              </a>
              . Riftbound catalog data from{" "}
              <a
                href="https://api.riftcodex.com/docs"
                className="text-gray-400 transition-colors hover:text-tint-teal"
                target="_blank"
                rel="noopener noreferrer"
              >
                RiftCodex
              </a>
              . Prices scraped from Canadian retailers where available.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
              <a href="/about" className="text-gray-400 hover:text-white">
                How we get prices
              </a>
              <a href="/privacy" className="text-gray-400 hover:text-white">
                Privacy
              </a>
              <a href="/terms" className="text-gray-400 hover:text-white">
                Terms
              </a>
              <a href="/contact" className="text-gray-400 hover:text-white">
                Contact
              </a>
              <a href="/data-deletion" className="text-gray-400 hover:text-white">
                Data deletion
              </a>
            </div>
            <div className="mt-2 flex justify-center">
              <PriceFreshnessStatus compact />
            </div>
          </footer>
        </SessionProvider>
        <BuyClickTracker />
        <Analytics />
      </body>
    </html>
  );
}
