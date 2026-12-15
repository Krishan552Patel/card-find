import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { games, previewNav, type GameId, type PreviewCard } from "../_data";

export function cx(...classes: Array<string | false | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function themeFor(gameId: GameId) {
  return games.find((game) => game.id === gameId) ?? games[0];
}

export function PreviewChrome({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#070a12] text-white">
      <div className="border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center text-xs font-semibold uppercase tracking-[0.22em] text-amber-200">
        Local design preview · LIVE — actions here write to your real database
      </div>
      <header className="sticky top-0 z-40 border-b-2 border-white/10 bg-[#070a12]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl min-w-0 flex-col gap-3 px-4 py-4 lg:flex-row lg:items-center lg:justify-between">
          <Link href="/design-preview" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-emerald-400 bg-emerald-400 text-sm font-black text-[#07110d]">
              KP
            </span>
            <span>
              <span className="block text-sm font-black uppercase tracking-[0.24em] text-white">Preview Mode</span>
              <span className="block text-xs font-bold uppercase tracking-wider text-gray-500">No live routes changed</span>
            </span>
          </Link>
          <div className="w-full min-w-0 max-w-full overflow-hidden lg:w-auto">
            <nav className="flex max-w-full gap-2 overflow-x-auto pb-1 lg:pb-0">
              {previewNav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="shrink-0 rounded-lg border-2 border-white/10 bg-[#101827] px-3 py-2 text-xs font-black uppercase tracking-wider text-gray-300 transition hover:border-emerald-400/50 hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  copy,
  children,
}: {
  eyebrow: string;
  title: string;
  copy: string;
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden border-b-2 border-white/10 px-4 py-12">
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(135deg,rgba(16,185,129,0.2),rgba(8,13,24,0.35)_44%,rgba(6,182,212,0.12))]" />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-4xl">
          <Kicker>{eyebrow}</Kicker>
          <h1 className="mt-5 text-4xl font-black uppercase leading-none tracking-normal text-white sm:text-6xl">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-sm font-medium leading-7 text-gray-300 sm:text-base">{copy}</p>
        </div>
        {children}
      </div>
    </section>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-lg border-2 border-emerald-400/30 bg-[#101827]/80 px-3 py-2 text-xs font-black uppercase tracking-[0.22em] text-emerald-300">
      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.9)]" />
      {children}
    </div>
  );
}

export function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="text-xs font-black uppercase tracking-[0.24em] text-emerald-300">{eyebrow}</p>
      <h2 className="mt-2 max-w-4xl text-3xl font-black uppercase leading-none tracking-normal text-white sm:text-4xl">
        {title}
      </h2>
    </div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("min-w-0 rounded-lg border-2 border-white/10 bg-[#0d1421] p-5", className)}>{children}</section>;
}

export function StatCard({
  label,
  value,
  sub,
  tone = "text-white",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border-2 border-white/10 bg-[#060a12] p-4">
      <div className="text-[10px] font-black uppercase tracking-[0.22em] text-gray-500">{label}</div>
      <div className={cx("mt-2 font-mono text-2xl font-black", tone)}>{value}</div>
      {sub && <div className="mt-1 text-xs font-bold text-gray-500">{sub}</div>}
    </div>
  );
}

export function SegmentedControl({
  items,
  activeIndex = 0,
  accent = "bg-emerald-400 text-[#07110d]",
}: {
  items: string[];
  activeIndex?: number;
  accent?: string;
}) {
  return (
    <div className="flex overflow-hidden rounded-lg border-2 border-white/10 bg-[#101827]">
      {items.map((item, index) => (
        <button
          key={item}
          className={cx(
            "px-3 py-2 text-xs font-black uppercase tracking-wider",
            index === activeIndex ? accent : "text-gray-400 hover:bg-white/5 hover:text-white",
          )}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

export function GameBadge({ gameId }: { gameId: GameId }) {
  const theme = themeFor(gameId);
  return <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-black uppercase text-[#07110d]", theme.bg)}>{theme.label}</span>;
}

export function PreviewCardTile({ card }: { card: PreviewCard }) {
  const theme = themeFor(card.game);
  const isDown = card.move.startsWith("-");

  return (
    <article className={cx("group rounded-lg border-2 bg-[#0d1421] p-2 transition hover:-translate-y-1", theme.border, theme.shadow)}>
      {card.imageUrl ? (
        <div className="relative aspect-[5/7] overflow-hidden rounded-md bg-[#060a12]">
          <Image
            src={card.imageUrl}
            alt={card.name}
            width={260}
            height={364}
            className="h-full w-full rounded-none object-cover transition duration-300 group-hover:scale-105"
            sizes="(min-width: 1280px) 25vw, (min-width: 640px) 33vw, 50vw"
          />
          <span className={cx("absolute right-2 top-2 rounded-md px-2 py-1 text-[10px] font-black uppercase tracking-wider text-[#07110d]", theme.bg)}>
            {theme.label}
          </span>
        </div>
      ) : (
        <FallbackCardArt card={card} />
      )}
      <div className="pt-3">
        <h3 className="truncate text-sm font-black text-white" title={card.name}>{card.name}</h3>
        <p className="mt-1 truncate text-xs font-bold text-gray-500">{card.set}</p>
        <p className="mt-1 truncate text-xs text-gray-600">{card.meta}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="font-mono text-sm font-black text-emerald-300">{card.price}</span>
          <span className={cx("rounded-md px-2 py-1 text-[10px] font-black", isDown ? "bg-red-500/15 text-red-300" : "bg-emerald-400/15 text-emerald-300")}>
            {card.move}
          </span>
        </div>
      </div>
    </article>
  );
}

export function FallbackCardArt({ card, large = false }: { card: PreviewCard; large?: boolean }) {
  const theme = themeFor(card.game);
  const style = { "--preview-accent": theme.accent } as CSSProperties;

  return (
    <div
      style={style}
      className={cx(
        "relative flex aspect-[5/7] flex-col justify-between overflow-hidden rounded-md border-2 bg-[#111827] p-4",
        large ? "w-full" : "",
        theme.border,
      )}
    >
      <div className="absolute inset-0 bg-[linear-gradient(135deg,var(--preview-accent),rgba(6,10,18,0.1)_34%,rgba(255,255,255,0.08)_68%,rgba(6,10,18,0.8))] opacity-45" />
      <div className="absolute inset-5 border-2 border-white/15" />
      <div className="relative">
        <GameBadge gameId={card.game} />
      </div>
      <div className="relative">
        <p className="text-xs font-black uppercase tracking-[0.22em] text-white/50">{card.meta}</p>
        <h3 className={cx("mt-2 font-black uppercase leading-none text-white", large ? "text-4xl" : "text-xl")}>{card.name}</h3>
      </div>
    </div>
  );
}

export function MiniCardRow({
  card,
  right,
  detail,
}: {
  card: PreviewCard;
  right?: ReactNode;
  detail?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-lg border-2 border-white/10 bg-[#060a12] p-3">
      <div className="h-14 w-10 overflow-hidden rounded-md bg-[#101827]">
        {card.imageUrl ? (
          <Image src={card.imageUrl} alt={card.name} width={40} height={56} className="h-full w-full object-cover" sizes="40px" />
        ) : (
          <FallbackCardArt card={card} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-black text-white">{card.name}</p>
          <GameBadge gameId={card.game} />
        </div>
        <p className="mt-0.5 truncate text-xs text-gray-500">{detail ?? `${card.set} / ${card.meta}`}</p>
      </div>
      {right}
    </div>
  );
}

export function MockChart({ accent = "#34d399" }: { accent?: string }) {
  const style = { "--chart-accent": accent } as CSSProperties;

  return (
    <div style={style} className="h-[260px]">
      <svg viewBox="0 0 720 260" className="h-full w-full" role="img" aria-label="Mock market history chart">
        <defs>
          <linearGradient id="previewChartFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--chart-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[40, 90, 140, 190, 240].map((y) => (
          <line key={y} x1="0" x2="720" y1={y} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="6 8" />
        ))}
        <path
          d="M0 210 C60 190 95 152 145 162 C205 176 220 88 282 104 C350 122 378 52 430 72 C492 96 516 152 575 122 C632 94 666 62 720 76 L720 260 L0 260 Z"
          fill="url(#previewChartFill)"
        />
        <path
          d="M0 210 C60 190 95 152 145 162 C205 176 220 88 282 104 C350 122 378 52 430 72 C492 96 516 152 575 122 C632 94 666 62 720 76"
          fill="none"
          stroke="var(--chart-accent)"
          strokeLinecap="round"
          strokeWidth="4"
        />
        <path
          d="M0 220 C88 210 122 188 178 194 C250 202 298 142 352 152 C420 164 474 110 532 120 C604 134 650 102 720 116"
          fill="none"
          stroke="#10b981"
          strokeLinecap="round"
          strokeWidth="3"
          opacity="0.9"
        />
        <g className="font-mono text-[22px] font-bold" fill="rgba(255,255,255,0.42)">
          <text x="0" y="255">30D</text>
          <text x="320" y="255">15D</text>
          <text x="660" y="255">TODAY</text>
        </g>
      </svg>
    </div>
  );
}

export function PreviewTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: Array<Array<ReactNode>>;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border-2 border-white/10 bg-[#0d1421]">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="border-b-2 border-white/10 bg-[#121b2b] text-xs font-black uppercase tracking-widest text-gray-500">
            <tr>
              {headers.map((header) => (
                <th key={header} className="px-5 py-4">{header}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {rows.map((row, index) => (
              <tr key={index} className="hover:bg-white/[0.03]">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="px-5 py-4">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SurfaceLink({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className="group rounded-lg border-2 border-white/10 bg-[#0d1421] p-5 transition hover:-translate-y-1 hover:border-emerald-400/45">
      <h3 className="text-xl font-black uppercase tracking-normal text-white">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-gray-500">{detail}</p>
      <span className="mt-5 inline-flex text-xs font-black uppercase tracking-[0.2em] text-emerald-300">Open preview</span>
    </Link>
  );
}
