"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Home, Layers, LayoutGrid, Search, Star, TrendingUp, User } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shadcn/command";

/**
 * Global ⌘K / Ctrl-K command palette: quick navigation + a "search the catalog"
 * action. Complements the inline SearchBar (which keeps its rich async
 * autocomplete); this is the keyboard-first jump-around.
 */
export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { data: session } = useSession();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  function runSearch() {
    const q = query.trim();
    if (!q) return;
    setOpen(false);
    // ponytail: routes to the FAB catalog search; game-aware routing lives in the
    // inline SearchBar — add here too if the palette needs it.
    router.push(`/cards?q=${encodeURIComponent(q)}`);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Command menu"
      description="Quick search and navigation"
    >
      <CommandInput
        placeholder="Search or jump to…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        {query.trim() ? (
          <CommandGroup heading="Search">
            <CommandItem value={`search ${query}`} onSelect={runSearch}>
              <Search />
              Search cards for “{query.trim()}”
            </CommandItem>
          </CommandGroup>
        ) : null}
        <CommandGroup heading="Navigation">
          <CommandItem value="home" onSelect={() => go("/")}>
            <Home />
            Home
          </CommandItem>
          <CommandItem value="games browse cards" onSelect={() => go("/games")}>
            <LayoutGrid />
            Games
          </CommandItem>
          <CommandItem value="trending movers" onSelect={() => go("/trending")}>
            <TrendingUp />
            Trending
          </CommandItem>
          {session?.user ? (
            <>
              <CommandItem value="watchlist" onSelect={() => go("/watchlist")}>
                <Star />
                Watchlist
              </CommandItem>
              <CommandItem value="decks deck checkout" onSelect={() => go("/account/decks")}>
                <Layers />
                Decks
              </CommandItem>
              <CommandItem value="account settings profile" onSelect={() => go("/account")}>
                <User />
                Account
              </CommandItem>
            </>
          ) : null}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
