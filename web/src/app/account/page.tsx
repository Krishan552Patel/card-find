"use client";
import { useSession } from "next-auth/react";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import RecentlyViewed from "@/components/RecentlyViewed";

interface CollectionSummary {
  totalCards: number;
  currentValue: number;
  costBasis: number;
  pricedCards: number;
  valueChangeCad: number | null;
  valueChangePercent: number | null;
  snapshotCount: number;
}
interface AlertSummary { total: number; active: number; }
interface CollectionApiRow {
  printing_unique_id: string;
  quantity: number;
  acquired_price: number | null;
  game?: "fab" | "magic" | "pokemon" | "riftbound";
}
interface AlertHistoryRow {
  id: string; card_name: string | null; trigger_type: string | null;
  price_at_fire: number | null; fired_at: string;
}
const GAME_LABELS: Record<string, string> = {
  fab: "Flesh & Blood", magic: "Magic", pokemon: "Pokémon", riftbound: "Riftbound",
};
const GAME_DOT: Record<string, string> = {
  fab: "bg-red-500", magic: "bg-sky-500", pokemon: "bg-amber-500", riftbound: "bg-purple-500",
};
const TRIGGER_LABELS: Record<string, string> = {
  price_threshold: "Price $", pct_change: "Price %", in_stock: "Back in stock", out_of_stock: "Out of stock",
};
const ALL_GAMES: [string, string][] = [
  ["fab", "Flesh & Blood"], ["magic", "Magic"], ["pokemon", "Pokémon"], ["riftbound", "Riftbound"],
];
const AVATAR_SWATCHES = ["#dc2626", "#0284c7", "#d97706", "#7c3aed", "#059669", "#db2777", "#475569"];
interface PriceMap { [key: string]: number | undefined; }
interface AlertApiRow {
  active: boolean;
}
interface SnapshotSummary {
  snapshots: unknown[];
  changeCad: number | null;
  changePercent: number | null;
}

function AccountDashboardInner() {
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  const isAdmin = session?.user?.role === "admin" || session?.user?.role === "super_admin";
  const [collSummary, setCollSummary] = useState<CollectionSummary | null>(null);
  const [alertSummary, setAlertSummary] = useState<AlertSummary | null>(null);
  const [perGame, setPerGame] = useState<{ game: string; count: number }[]>([]);
  const [recentFires, setRecentFires] = useState<AlertHistoryRow[]>([]);
  // Profile settings
  const [prefGames, setPrefGames] = useState<string[]>([]);
  const [prefCurrency, setPrefCurrency] = useState("CAD");
  const [avatarColor, setAvatarColor] = useState<string>("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [bio, setBio] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  // Email verification banner
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(false);
  const [resendSent, setResendSent] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendError, setResendError] = useState("");
  const justVerified = searchParams.get("verified") === "1";
  const verifyError  = searchParams.get("verifyError");
  const verificationEmailFailed = searchParams.get("verificationEmail") === "failed";

  useEffect(() => {
    fetch("/api/account/collection").then(r => r.json()).then(async (rows: CollectionApiRow[]) => {
      const totalCards = rows.reduce((s, r) => s + r.quantity, 0);
      const costBasis = rows.reduce((s, r) => s + (r.acquired_price ?? 0) * r.quantity, 0);

      // Per-game card counts for the breakdown chip row
      const gameCounts = new Map<string, number>();
      for (const r of rows) {
        const g = r.game ?? "fab";
        gameCounts.set(g, (gameCounts.get(g) ?? 0) + r.quantity);
      }
      setPerGame([...gameCounts.entries()].map(([game, count]) => ({ game, count }))
        .sort((a, b) => b.count - a.count));

      let prices: PriceMap = {};

      if (rows.length > 0) {
        const ids = [...new Set(rows.map((r) => r.printing_unique_id))].join(",");
        prices = await fetch(`/api/collection/prices?ids=${encodeURIComponent(ids)}`)
          .then((r) => (r.ok ? r.json() : {}))
          .catch(() => ({}));
      }

      const currentValue = rows.reduce(
        (sum, row) => sum + (prices[row.printing_unique_id] ?? 0) * row.quantity,
        0
      );
      const pricedCards = rows.reduce(
        (sum, row) => sum + (prices[row.printing_unique_id] != null ? row.quantity : 0),
        0
      );
      let snapshotSummary: SnapshotSummary | null = null;

      if (totalCards > 0) {
        snapshotSummary = await fetch("/api/account/collection/value-snapshots", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            marketValueCad: currentValue,
            costBasisCad: costBasis,
            totalCards,
            pricedCards,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }

      setCollSummary({
        totalCards,
        currentValue,
        costBasis,
        pricedCards,
        valueChangeCad: snapshotSummary?.changeCad ?? null,
        valueChangePercent: snapshotSummary?.changePercent ?? null,
        snapshotCount: snapshotSummary?.snapshots?.length ?? 0,
      });
    });
    fetch("/api/account/alerts").then(r => r.json()).then((rows: AlertApiRow[]) => {
      setAlertSummary({ total: rows.length, active: rows.filter((a) => a.active).length });
    });
    fetch("/api/account/alerts/history").then(r => r.ok ? r.json() : []).then((h: AlertHistoryRow[]) => {
      setRecentFires(Array.isArray(h) ? h.slice(0, 5) : []);
    }).catch(() => {});
    // Profile + verification status
    fetch("/api/account/me").then(r => r.ok ? r.json() : null).then((me: {
      email_verified?: boolean; preferred_games?: string[] | null;
      preferred_currency?: string; avatar_color?: string | null; bio?: string | null;
      avatar_url?: string | null;
    } | null) => {
      if (!me) return;
      setEmailVerified(Boolean(me.email_verified));
      setPrefGames(Array.isArray(me.preferred_games) ? me.preferred_games : []);
      setPrefCurrency(me.preferred_currency ?? "CAD");
      setAvatarColor(me.avatar_color ?? "");
      setAvatarUrl(me.avatar_url ?? null);
      setBio(me.bio ?? "");
    }).catch(() => {});
  }, []);

  async function saveProfile() {
    await fetch("/api/account/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preferred_games: prefGames,
        preferred_currency: prefCurrency,
        avatar_color: avatarColor || null,
        bio: bio.trim() || null,
      }),
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2000);
  }

  async function uploadAvatar(file: File) {
    setAvatarError("");
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError("Image is too large (max 2 MB).");
      return;
    }
    setAvatarUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/account/avatar", { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Upload failed.");
      setAvatarUrl(data.avatar_url);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function removeAvatar() {
    setAvatarError("");
    setAvatarUploading(true);
    try {
      await fetch("/api/account/avatar", { method: "DELETE" });
      setAvatarUrl(null);
    } finally {
      setAvatarUploading(false);
    }
  }

  async function resendVerification() {
    setResendLoading(true);
    setResendError("");
    try {
      const res = await fetch("/api/auth/resend-verification", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "Could not send verification email.");
      }
      setResendSent(true);
    } catch (err) {
      setResendError(err instanceof Error ? err.message : "Could not send verification email.");
    } finally {
      setResendLoading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">

      {/* ── Email verification banners ── */}
      {justVerified && (
        <div className="mb-6 flex items-center gap-3 rounded-lg border-2 border-accent-teal/30 bg-accent-teal/10 px-4 py-3 text-sm text-tint-teal">
          <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Your email has been verified. All features are now unlocked.
        </div>
      )}
      {verifyError && (
        <div className="mb-6 flex items-center gap-3 rounded-lg border-2 border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
          {verifyError === "invalid"
            ? "That verification link has expired or was already used."
            : "Something went wrong verifying your email."}
          {" "}
          <button onClick={resendVerification} disabled={resendLoading || resendSent} className="underline hover:no-underline disabled:opacity-50">
            {resendSent ? "Sent!" : resendLoading ? "Sending…" : "Send a new link"}
          </button>
          {resendError && <span className="ml-2 text-red-200">{resendError}</span>}
        </div>
      )}
      {verificationEmailFailed && !justVerified && emailVerified === false && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border-2 border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <svg className="mt-0.5 h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <div className="flex-1">
            <strong className="font-semibold">Account created, but the verification email did not send.</strong>
            {" "}Try sending a new verification link before setting price alerts.
            {" "}
            <button onClick={resendVerification} disabled={resendLoading || resendSent} className="underline hover:no-underline disabled:opacity-50">
              {resendSent ? "Sent!" : resendLoading ? "Sending..." : "Send verification email"}
            </button>
            {resendError && <span className="ml-2 text-red-100">{resendError}</span>}
          </div>
        </div>
      )}
      {!verificationEmailFailed && !justVerified && !verifyError && emailVerified === false && !verifyBannerDismissed && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border-2 border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          <svg className="mt-0.5 h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <div className="flex-1">
            <strong className="font-semibold">Please verify your email</strong> — check your inbox for a verification link.
            {" "}
            <button onClick={resendVerification} disabled={resendLoading || resendSent} className="underline hover:no-underline disabled:opacity-50">
              {resendSent ? "Sent!" : resendLoading ? "Sending…" : "Resend"}
            </button>
            {resendError && <span className="ml-2 text-red-300">{resendError}</span>}
          </div>
          <button onClick={() => setVerifyBannerDismissed(true)} className="text-amber-400 hover:text-amber-200 text-lg leading-none" aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="flex items-center gap-4 mb-8">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt=""
            className="w-16 h-16 rounded-full object-cover border border-border-default shrink-0"
          />
        ) : (
          <span
            className="w-16 h-16 rounded-full flex items-center justify-center text-white font-black text-2xl border border-border-default shrink-0"
            style={{ background: avatarColor || "#475569" }}
          >
            {(session?.user?.name || session?.user?.email || "?")[0]?.toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white mb-1 truncate">
            Welcome back{session?.user?.name ? `, ${session.user.name}` : ""}
          </h1>
          <p className="text-gray-400 text-sm flex items-center gap-2">
            <span className="truncate">{session?.user?.email}</span>
            {emailVerified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-teal/10 px-2 py-0.5 text-[10px] font-medium text-tint-teal shrink-0">
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" />
                </svg>
                Verified
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <Link href="/account/collection" className="bg-panel border border-border-default hover:border-white/20 rounded-lg p-6 transition group">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-accent-teal/15 flex items-center justify-center">
              <svg className="w-5 h-5 text-tint-teal" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-white group-hover:text-tint-teal transition">Collection</h2>
          </div>
          {collSummary ? (
            <div className="space-y-1">
              <p className="text-3xl font-black font-mono text-white">{collSummary.totalCards}</p>
              <p className="text-sm text-gray-400">cards owned</p>
              {collSummary.currentValue > 0 && (
                <>
                  <p className="text-sm font-bold font-mono text-tint-teal mt-2">
                    CA${collSummary.currentValue.toFixed(2)} market value
                  </p>
                  {collSummary.valueChangeCad !== null ? (
                    <p className={`text-xs mt-1 font-mono ${
                      collSummary.valueChangeCad >= 0 ? "text-price-up" : "text-price-down"
                    }`}>
                      {collSummary.valueChangeCad >= 0 ? "+" : "-"}CA${Math.abs(collSummary.valueChangeCad).toFixed(2)}
                      {collSummary.valueChangePercent !== null
                        ? ` (${collSummary.valueChangePercent >= 0 ? "+" : ""}${collSummary.valueChangePercent.toFixed(1)}%)`
                        : ""}
                      {" "}since previous snapshot
                    </p>
                  ) : collSummary.snapshotCount > 0 ? (
                    <p className="text-xs text-gray-500 mt-1">Value tracking started today</p>
                  ) : null}
                </>
              )}
              {collSummary.totalCards > collSummary.pricedCards && (
                <p className="text-xs text-gray-500 mt-1">
                  {collSummary.pricedCards} priced, {collSummary.totalCards - collSummary.pricedCards} without live NM price
                </p>
              )}
              {collSummary.costBasis > 0 && (
                <p className="text-xs text-gray-500 mt-2">Cost basis: CA${collSummary.costBasis.toFixed(2)}</p>
              )}
            </div>
          ) : (
            <div className="h-10 bg-white/10 rounded animate-pulse" />
          )}
        </Link>

        <Link href="/account/alerts" className="bg-panel border border-border-default hover:border-white/20 rounded-lg p-6 transition group">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-accent-teal/15 flex items-center justify-center">
              <svg className="w-5 h-5 text-tint-teal" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-white group-hover:text-tint-teal transition">Price Alerts</h2>
          </div>
          {alertSummary ? (
            <div className="space-y-1">
              <p className="text-3xl font-black font-mono text-white">{alertSummary.active}</p>
              <p className="text-sm text-gray-400">active alert{alertSummary.active !== 1 ? "s" : ""}</p>
              {alertSummary.total > alertSummary.active && (
                <p className="text-xs text-gray-500 mt-2">{alertSummary.total - alertSummary.active} paused</p>
              )}
            </div>
          ) : (
            <div className="h-10 bg-white/10 rounded animate-pulse" />
          )}
        </Link>
      </div>

      {/* Per-game collection breakdown + recent alert activity */}
      {(perGame.length > 0 || recentFires.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          {perGame.length > 0 && (
            <div className="bg-panel border border-border-default rounded-lg p-5">
              <h2 className="mb-3 text-[10px] font-bold text-gray-500">Collection by game</h2>
              <div className="space-y-2">
                {perGame.map(({ game, count }) => (
                  <div key={game} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-gray-300">
                      <span className={`w-2 h-2 rounded-full ${GAME_DOT[game] ?? "bg-gray-500"}`} />
                      {GAME_LABELS[game] ?? game}
                    </span>
                    <span className="text-gray-400">{count} card{count !== 1 ? "s" : ""}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {recentFires.length > 0 && (
            <div className="bg-panel border border-border-default rounded-lg p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[10px] font-bold text-gray-500">Recent alert activity</h2>
                <Link href="/account/alerts" className="text-xs font-bold text-tint-teal hover:text-tint-teal">View all</Link>
              </div>
              <ul className="space-y-2">
                {recentFires.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-gray-300">{f.card_name ?? "Card"}</span>
                    <span className="shrink-0 text-xs text-gray-500">
                      {TRIGGER_LABELS[f.trigger_type ?? "price_threshold"] ?? f.trigger_type}
                      {" · "}
                      {new Date(f.fired_at).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Recently viewed cards */}
      <RecentlyViewed />

      {/* Profile settings */}
      <div className="bg-panel border border-border-default rounded-lg p-6 mb-8">
        <h2 className="text-base font-bold text-white mb-4">Profile</h2>
        <div className="space-y-5">
          {/* Preferred games */}
          <div>
            <div className="text-sm font-bold text-white mb-2">Preferred games</div>
            <div className="flex flex-wrap gap-2">
              {ALL_GAMES.map(([slug, label]) => {
                const on = prefGames.includes(slug);
                return (
                  <button
                    key={slug}
                    onClick={() => setPrefGames(prev => on ? prev.filter(g => g !== slug) : [...prev, slug])}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border-2 transition ${
                      on ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal" : "bg-control border-white/10 text-gray-400 hover:text-white hover:border-white/20"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-500 mt-1.5">Used to focus your dashboard. Leave empty for all games.</p>
          </div>

          {/* Currency */}
          <div>
            <label className="block text-sm font-bold text-white mb-1">Preferred currency</label>
            <select
              value={prefCurrency}
              onChange={(e) => setPrefCurrency(e.target.value)}
              className="bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
            >
              <option value="CAD">CAD ($)</option>
              <option value="USD">USD ($)</option>
            </select>
            <p className="text-[11px] text-gray-500 mt-1">Prices are sourced in CAD; USD is shown as a converted estimate.</p>
          </div>

          {/* Profile photo */}
          <div>
            <div className="text-sm font-bold text-white mb-2">Profile photo</div>
            <div className="flex items-center gap-4">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt=""
                  className="w-16 h-16 rounded-full object-cover border border-border-default shrink-0"
                />
              ) : (
                <span
                  className="w-16 h-16 rounded-full flex items-center justify-center text-white font-black text-2xl shrink-0"
                  style={{ background: avatarColor || "#475569" }}
                >
                  {(session?.user?.name || session?.user?.email || "?")[0]?.toUpperCase()}
                </span>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className={`px-3 py-1.5 rounded-lg text-xs font-bold border border-border-default bg-control text-gray-300 hover:text-white hover:border-white/20 transition cursor-pointer ${avatarUploading ? "opacity-50 pointer-events-none" : ""}`}>
                  {avatarUploading ? "Uploading…" : avatarUrl ? "Change photo" : "Upload photo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={avatarUploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadAvatar(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {avatarUrl && (
                  <button
                    onClick={removeAvatar}
                    disabled={avatarUploading}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold border border-border-default bg-control text-gray-400 hover:text-red-300 hover:border-red-400/30 transition disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-gray-500 mt-1.5">PNG, JPEG, or WebP, up to 2 MB.</p>
            {avatarError && <p className="text-[11px] text-red-300 mt-1">{avatarError}</p>}
          </div>

          {/* Avatar colour — fallback shown when no photo is uploaded */}
          <div>
            <div className="text-sm font-bold text-white mb-2">
              Avatar colour {avatarUrl && <span className="font-normal text-gray-500">(used when no photo)</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_SWATCHES.map((c) => (
                <button
                  key={c}
                  onClick={() => setAvatarColor(c)}
                  className={`w-6 h-6 rounded-full border-2 transition ${avatarColor === c ? "border-white" : "border-transparent"}`}
                  style={{ background: c }}
                  aria-label={`Set avatar colour ${c}`}
                />
              ))}
            </div>
          </div>

          {/* Bio */}
          <div>
            <label className="block text-sm font-bold text-white mb-1">Bio</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 160))}
              rows={2}
              maxLength={160}
              placeholder="A short blurb about you and what you collect…"
              className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-text-muted focus:outline-none focus:border-accent-pink/60 resize-none"
            />
            <p className="text-[11px] text-gray-500 mt-0.5 font-mono">{bio.length}/160</p>
          </div>

          <button
            onClick={saveProfile}
            className="px-4 py-1.5 bg-primary text-primary-fg font-semibold rounded-lg text-sm hover:bg-tint-pink transition"
          >
            {profileSaved ? "Saved ✓" : "Save Profile"}
          </button>
        </div>
      </div>


      <div className="flex flex-wrap gap-3">
        {isAdmin && (
          <Link href="/admin" className="px-4 py-2 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition">
            Admin Dashboard
          </Link>
        )}
        <Link href="/cards" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Browse Cards</Link>
        <Link href="/trending" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Trending</Link>
        <Link href="/watchlist" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Watchlist</Link>
        <Link href="/borrowing" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Borrowing</Link>
        <Link href="/trade-binder" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Trade Binder</Link>
        <Link href="/account/notifications" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Notifications</Link>
        <Link href="/account/security" className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-gray-300 rounded-lg text-sm font-bold transition">Security</Link>
      </div>
    </div>
  );
}

export default function AccountDashboard() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <AccountDashboardInner />
    </Suspense>
  );
}
