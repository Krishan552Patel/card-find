import type { Metadata } from "next";
import Link from "next/link";
import SearchBar from "@/components/SearchBar";

// Site-wide 404: unknown routes and card pages that call notFound() (a bad or
// retired card id). Card pages stream through loading.tsx, so Next can only
// send noindex rather than a 404 status there — this page makes sure the
// visitor still gets a way forward instead of a bare "404".
export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false },
};

const GAMES = [
  { href: "/cards", label: "Flesh and Blood" },
  { href: "/magic", label: "Magic: The Gathering" },
  { href: "/pokemon", label: "Pokémon TCG" },
  { href: "/riftbound", label: "Riftbound" },
];

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="font-mono text-sm text-gray-400">404</p>
      <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">We couldn&apos;t find that page</h1>
      <p className="mt-3 text-sm leading-6 text-gray-300">
        The card or page may have moved, or the link is mistyped. Search for the card by name or
        number instead.
      </p>
      <div className="mt-8 w-full">
        <SearchBar large />
      </div>
      <nav aria-label="Browse games" className="mt-8 flex flex-wrap justify-center gap-2">
        {GAMES.map((game) => (
          <Link
            key={game.href}
            href={game.href}
            className="rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-bold text-gray-200 transition hover:border-white/25 hover:text-white"
          >
            {game.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
