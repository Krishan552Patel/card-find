"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef, useEffect, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import { Bell, ChevronDown, Menu } from "lucide-react";
import SearchBar from "./SearchBar";
import CommandPalette from "./CommandPalette";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shadcn/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/shadcn/sheet";
import BrandMark from "@/components/BrandMark";

interface Notification {
  id: string;
  type: string;
  from_user_id: string | null;
  from_user_name: string | null;
  read: boolean;
  created_at: string;
}

// Shared class strings (module scope so NotificationBell uses them too).
const iconChip =
  "flex h-9 w-9 items-center justify-center rounded-lg border border-border-default bg-control text-gray-300 transition hover:border-white/30 hover:text-white";
const unreadBadge =
  "absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-teal text-[10px] font-black text-primary-fg";

/**
 * Notification bell + panel. Built on shadcn Popover (Radix handles outside-click,
 * Escape, focus and portaling). Refreshes on open; "Mark all read" closes the panel.
 */
function NotificationBell({
  notifications,
  unreadCount,
  onOpen,
  onMarkAllRead,
  panelWidth,
}: {
  notifications: Notification[];
  unreadCount: number;
  onOpen: () => void;
  onMarkAllRead: () => void;
  panelWidth: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen();
      }}
    >
      <PopoverTrigger asChild>
        <button className={`relative ${iconChip}`} aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className={unreadBadge}>{unreadCount > 9 ? "9+" : unreadCount}</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className={`${panelWidth} overflow-hidden rounded-lg border border-border-default bg-panel p-0 shadow-2xl shadow-black/40`}
      >
        <div className="flex items-center justify-between border-b border-border-default px-4 py-2.5">
          <span className="text-xs font-mono font-medium text-white">
            Notifications
          </span>
          {unreadCount > 0 && (
            <button
              onClick={() => {
                onMarkAllRead();
                setOpen(false);
              }}
              className="text-xs font-bold text-gray-400 transition hover:text-tint-teal"
            >
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm font-bold text-gray-500">
            No new notifications
          </p>
        ) : (
          <ul className="max-h-80 overflow-y-auto divide-y divide-white/10">
            {notifications.map((n) => (
              <li key={n.id} className="px-4 py-3">
                <p className="text-sm text-gray-300">{n.type}</p>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const pathname = usePathname();
  const { data: session } = useSession();
  const notificationsLoadingRef = useRef(false);

  const onRiftbound = pathname === "/riftbound" || pathname.startsWith("/riftbound/");
  const onMagic = pathname === "/magic" || pathname.startsWith("/magic/");
  const onPokemon = pathname === "/pokemon" || pathname.startsWith("/pokemon/");
  // /trending now serves all games via ?game=. Preserve the current game so the
  // Trending tab takes the user to the matching board.
  const trendingHref = onRiftbound
    ? "/trending?game=riftbound"
    : onMagic
    ? "/trending?game=magic"
    : onPokemon
    ? "/trending?game=pokemon"
    : "/trending";
  const deckCheckoutHref = "/account/decks";

  const navLinks = [
    { href: "/games", label: "Games" },
    { href: trendingHref, label: "Trending" },
    ...(session?.user
      ? [
          { href: "/watchlist", label: "Watchlist" },
          { href: deckCheckoutHref, label: "Deck" },
        ]
      : []),
  ];

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    if (href === "/games") {
      return (
        pathname.startsWith("/games") ||
        pathname.startsWith("/cards") ||
        pathname.startsWith("/riftbound") ||
        pathname.startsWith("/magic") ||
        pathname.startsWith("/pokemon")
      );
    }
    if (href.startsWith("/trending")) {
      return pathname === "/trending";
    }
    if (href === "/account/decks") {
      return pathname === "/account/decks" || pathname === "/deck-checkout" || pathname === "/magic/deck-checkout";
    }
    return pathname.startsWith(href);
  }

  const fetchNotifications = useCallback(async () => {
    if (!session?.user?.id) return;
    if (notificationsLoadingRef.current) return;
    notificationsLoadingRef.current = true;
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) setNotifications(await res.json());
    } catch {
      // The API handles/logs transient database saturation; keep the nav quiet.
    } finally {
      notificationsLoadingRef.current = false;
    }
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id) return;
    // Last-seen heartbeat for the admin usage stats — at most once per hour
    // per browser (localStorage-throttled), fire-and-forget.
    const last = Number(localStorage.getItem("lastSeenPingAt") ?? 0);
    if (Date.now() - last < 60 * 60 * 1000) return;
    localStorage.setItem("lastSeenPingAt", String(Date.now()));
    fetch("/api/account/ping", { method: "POST" }).catch(() => {});
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id) return;

    // Poll every 3 min while the tab is visible. Pause when hidden so a
    // dozen background tabs don't quietly burn through Vercel function
    // invocations all day. The bell button also forces a refresh on
    // open so users see fresh data when they actually look.
    let interval: ReturnType<typeof setInterval> | null = null;
    function start() {
      if (interval !== null) return;
      interval = setInterval(fetchNotifications, 180_000);
    }
    function stop() {
      if (interval === null) return;
      clearInterval(interval);
      interval = null;
    }
    function onVisibility() {
      if (document.hidden) {
        stop();
      } else {
        fetchNotifications();
        start();
      }
    }

    fetchNotifications();
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchNotifications, session?.user?.id]);

  async function markAllRead() {
    await fetch("/api/notifications", { method: "PATCH" });
    setNotifications([]);
  }

  const unreadCount = notifications.length;
  const userInitial = session?.user
    ? (session.user.name || session.user.email || "?")[0].toUpperCase()
    : "?";
  const isAdmin = session?.user?.role === "admin" || session?.user?.role === "super_admin";

  // Shared class strings.
  // Neon Minimal header: plain text links in secondary grey, white when active.
  const navLinkBase = "rounded-lg px-3 py-2 text-sm font-medium transition";
  const navLinkActive = "text-white";
  const navLinkIdle = "text-text-secondary hover:text-white";
  const userMenuItem =
    "cursor-pointer px-4 py-2.5 text-sm font-bold text-gray-300 focus:bg-white/5 focus:text-white";

  return (
    <nav className="sticky top-0 z-50 border-b border-border-default bg-bg/95 backdrop-blur">
      <CommandPalette />
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex items-center gap-4 h-14">
          {/* Logo */}
          <Link href="/" className="flex shrink-0 items-center" aria-label="Card Find home">
            <BrandMark />
          </Link>

          {/* Search Bar — desktop */}
          <div className="hidden md:block flex-1 max-w-md">
            <SearchBar />
          </div>

          {/* Nav Links + Auth — desktop */}
          <div className="hidden md:flex items-center gap-1.5 ml-auto">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`${navLinkBase} ${isActive(link.href) ? navLinkActive : navLinkIdle}`}
              >
                {link.label}
              </Link>
            ))}

            {/* Bell icon — only when logged in */}
            {session?.user && (
              <div className="ml-1">
                <NotificationBell
                  notifications={notifications}
                  unreadCount={unreadCount}
                  onOpen={fetchNotifications}
                  onMarkAllRead={markAllRead}
                  panelWidth="w-80"
                />
              </div>
            )}

            {/* Auth section */}
            {session?.user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="group ml-1 flex items-center gap-2 rounded-lg border border-border-default bg-control px-2.5 py-1.5 text-sm font-bold text-gray-200 transition hover:border-white/30 hover:text-white data-[state=open]:border-accent-teal/50 data-[state=open]:text-white">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-black text-primary-fg">
                      {userInitial}
                    </span>
                    <span className="max-w-[120px] truncate">
                      {session.user.name || session.user.email}
                    </span>
                    <ChevronDown className="h-3 w-3 transition-transform group-data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={8}
                  className="w-48 rounded-lg border border-border-default bg-panel p-1 shadow-2xl shadow-black/40"
                >
                  <DropdownMenuItem asChild className={userMenuItem}>
                    <Link href="/account">My Account</Link>
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem
                      asChild
                      className="cursor-pointer px-4 py-2.5 text-sm font-bold text-tint-teal focus:bg-white/5 focus:text-tint-teal"
                    >
                      <Link href="/admin">Admin Dashboard</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild className={userMenuItem}>
                    <Link href="/account/collection">Collection</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className={userMenuItem}>
                    <Link href="/account/alerts">Price Alerts</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className={userMenuItem}>
                    <Link href="/borrowing">Borrowing</Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-white/10" />
                  <DropdownMenuItem
                    onSelect={() => signOut({ callbackUrl: "/" })}
                    className="cursor-pointer px-4 py-2.5 text-sm font-bold text-red-300 focus:bg-white/5 focus:text-red-200"
                  >
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                href="/login"
                className="ml-2 rounded-full border border-border-strong px-4 py-1.5 text-sm font-medium text-white transition hover:border-white/40"
              >
                Log in
              </Link>
            )}
          </div>

          {/* Mobile: search icon + hamburger */}
          <div className="flex items-center gap-2 ml-auto md:hidden">
            {session?.user && (
              <NotificationBell
                notifications={notifications}
                unreadCount={unreadCount}
                onOpen={fetchNotifications}
                onMarkAllRead={markAllRead}
                panelWidth="w-72"
              />
            )}

            <button
              className={iconChip}
              onClick={() => {
                setMobileSearchOpen(!mobileSearchOpen);
                setMenuOpen(false);
              }}
              aria-label="Toggle search"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>

            <Sheet
              open={menuOpen}
              onOpenChange={(next) => {
                setMenuOpen(next);
                if (next) setMobileSearchOpen(false);
              }}
            >
              <SheetTrigger asChild>
                <button className={iconChip} aria-label="Open menu">
                  <Menu className="h-6 w-6" />
                </button>
              </SheetTrigger>
              <SheetContent
                side="right"
                className="w-72 border-l border-border-default bg-bg p-0 sm:max-w-sm"
              >
                <SheetHeader className="border-b border-border-default">
                  <SheetTitle className="text-base font-mono font-medium text-white">
                    Menu
                  </SheetTitle>
                </SheetHeader>
                <div className="space-y-1.5 overflow-y-auto p-4">
                  {navLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={`flex min-h-11 items-center ${navLinkBase} ${isActive(link.href) ? navLinkActive : navLinkIdle}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      {link.label}
                    </Link>
                  ))}

                  <div className="my-2 border-t border-border-default" />

                  {session?.user ? (
                    <>
                      <div className="flex items-center gap-2 px-1 py-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-black text-primary-fg">
                          {userInitial}
                        </span>
                        <span className="truncate text-sm text-gray-400">
                          {session.user.name || session.user.email}
                        </span>
                      </div>
                      <Link
                        href="/account"
                        className="block rounded-lg px-3 py-2 text-sm font-bold text-gray-300 transition hover:bg-white/5 hover:text-white"
                        onClick={() => setMenuOpen(false)}
                      >
                        My Account
                      </Link>
                      {isAdmin && (
                        <Link
                          href="/admin"
                          className="block rounded-lg px-3 py-2 text-sm font-bold text-tint-teal transition hover:bg-white/5 hover:text-tint-teal"
                          onClick={() => setMenuOpen(false)}
                        >
                          Admin Dashboard
                        </Link>
                      )}
                      <Link
                        href="/account/collection"
                        className="block rounded-lg px-3 py-2 text-sm font-bold text-gray-300 transition hover:bg-white/5 hover:text-white"
                        onClick={() => setMenuOpen(false)}
                      >
                        Collection
                      </Link>
                      <Link
                        href="/account/alerts"
                        className="block rounded-lg px-3 py-2 text-sm font-bold text-gray-300 transition hover:bg-white/5 hover:text-white"
                        onClick={() => setMenuOpen(false)}
                      >
                        Price Alerts
                      </Link>
                      <Link
                        href="/borrowing"
                        className="block rounded-lg px-3 py-2 text-sm font-bold text-gray-300 transition hover:bg-white/5 hover:text-white"
                        onClick={() => setMenuOpen(false)}
                      >
                        Borrowing
                      </Link>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          signOut({ callbackUrl: "/" });
                        }}
                        className="w-full rounded-lg px-3 py-2 text-left text-sm font-bold text-red-300 transition hover:bg-white/5 hover:text-red-200"
                      >
                        Sign Out
                      </button>
                    </>
                  ) : (
                    <Link
                      href="/login"
                      className="block rounded-lg border-2 border-primary bg-primary px-3 py-2 text-center text-sm font-semibold text-primary-fg transition hover:bg-tint-pink"
                      onClick={() => setMenuOpen(false)}
                    >
                      Login / Register
                    </Link>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* Mobile search bar */}
        {mobileSearchOpen && (
          <div className="md:hidden pb-3">
            <SearchBar />
          </div>
        )}
      </div>
    </nav>
  );
}
