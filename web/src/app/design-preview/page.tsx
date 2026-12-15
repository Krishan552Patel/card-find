import Image from "next/image";
import Link from "next/link";
import { games, marketStats, previewCards, previewSurfaces } from "./_data";
import { cx, PageHeader, PreviewCardTile, SectionHeading, StatCard, SurfaceLink } from "./_components/preview-ui";
import { LiveGamesPreview } from "./_components/live-preview";

export default function DesignPreviewHubPage() {
  const fanCards = previewCards.filter((card) => card.imageUrl).slice(0, 4);
  const rotations = ["-rotate-12 translate-y-12", "-rotate-3 translate-y-4", "rotate-6 -translate-y-5", "rotate-12 translate-y-10"];

  return (
    <>
      <section className="relative isolate overflow-hidden border-b-2 border-white/10 px-4 py-20 sm:py-24">
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(135deg,rgba(16,185,129,0.22),rgba(8,13,24,0.35)_42%,rgba(6,182,212,0.16))]" />
        <div className="absolute inset-y-0 right-0 -z-10 hidden w-[58%] opacity-85 lg:block">
          <div className="absolute inset-0 bg-gradient-to-l from-[#070a12]/10 via-[#070a12]/55 to-[#070a12]" />
          <div className="absolute right-8 top-1/2 flex -translate-y-1/2 gap-4">
            {fanCards.map((card, index) => (
              <div key={card.id} className={cx("h-[360px] w-[258px] overflow-hidden rounded-lg border-2 border-white/20 bg-[#111827] shadow-2xl", rotations[index])}>
                <Image src={card.imageUrl ?? ""} alt={card.name} width={258} height={360} className="h-full w-full object-cover" sizes="258px" />
              </div>
            ))}
          </div>
        </div>

        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-lg border-2 border-emerald-400/30 bg-[#0e1624]/80 px-3 py-2 text-xs font-bold uppercase tracking-[0.24em] text-emerald-300">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.95)]" />
              Local Static Mock
            </div>
            <h1 className="max-w-4xl text-5xl font-black uppercase leading-[0.9] tracking-normal text-white sm:text-7xl lg:text-8xl">
              Full Site Design Preview
            </h1>
            <p className="mt-6 max-w-2xl text-base font-medium leading-7 text-gray-300 sm:text-lg">
              A reversible visual prototype for the entire card market app. These routes are static, local-only,
              and separated from production pages until approval.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/design-preview/cards" className="rounded-lg border-2 border-emerald-400 bg-emerald-400 px-5 py-3 text-sm font-black uppercase tracking-wide text-[#07110d] transition hover:bg-emerald-300">
                Review Cards
              </Link>
              <Link href="/design-preview/account" className="rounded-lg border-2 border-white/15 bg-[#101827] px-5 py-3 text-sm font-bold uppercase tracking-wide text-gray-200 transition hover:border-white/30 hover:bg-[#172033]">
                Review Account
              </Link>
              <Link href="/design-preview/admin" className="rounded-lg border-2 border-white/15 bg-[#101827] px-5 py-3 text-sm font-bold uppercase tracking-wide text-gray-200 transition hover:border-white/30 hover:bg-[#172033]">
                Review Admin
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b-2 border-white/10 bg-[#0b101b] px-4 py-10">
        <div className="mx-auto grid max-w-7xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {marketStats.map((stat) => (
            <StatCard key={stat.label} {...stat} />
          ))}
        </div>
      </section>

      <section className="border-b-2 border-white/10 px-4 py-16">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="Live Data" title="The preview now reads your real catalog APIs" />
          <div className="mt-8">
            <LiveGamesPreview />
          </div>
        </div>
      </section>

      <section className="border-b-2 border-white/10 px-4 py-16">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="Surface Map" title="Navigate the whole preview before touching live routes" />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {previewSurfaces.map((surface) => (
              <SurfaceLink key={surface.href} {...surface} />
            ))}
          </div>
        </div>
      </section>

      <section className="border-b-2 border-white/10 bg-[#080d17] px-4 py-16">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="Game Language" title="Game accents stay useful inside one shared system" />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {games.map((game) => (
              <article key={game.id} className={cx("rounded-lg border-2 bg-[#0d1421] p-5 transition hover:-translate-y-1", game.border, game.shadow)}>
                <div className="flex items-center justify-between">
                  <span className={cx("rounded-md px-2.5 py-1 text-xs font-black uppercase tracking-widest text-[#07110d]", game.bg)}>{game.label}</span>
                  <span className={cx("h-3 w-3 rounded-full", game.bg)} />
                </div>
                <h3 className={cx("mt-5 text-2xl font-black uppercase tracking-normal", game.text)}>{game.name}</h3>
                <p className="mt-3 text-sm leading-6 text-gray-400">Browse, compare, trend, and route collectors into a consistent preview flow.</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-16">
        <div className="mx-auto max-w-7xl">
          <PageHeader
            eyebrow="Card Treatment"
            title="Card-art first surfaces"
            copy="The preview keeps real card-art proportions, fallback card art, strong price hierarchy, and compact repeated item cards."
          />
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {previewCards.map((card) => (
              <PreviewCardTile key={card.id} card={card} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
