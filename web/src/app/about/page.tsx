import type { Metadata } from "next";
import Link from "next/link";
import { RETAILER_DISPLAY_NAMES } from "@/lib/retailers";

export const metadata: Metadata = {
  title: "How we get prices",
  description:
    "Which Canadian stores Card Find checks, how often prices update, and what the prices include.",
};

// Static page: no data fetching, so it is built once and served from the CDN.
const STORES = Object.values(RETAILER_DISPLAY_NAMES).sort((a, b) => a.localeCompare(b));

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-gray-300">
      <h1 className="text-3xl font-bold text-white">How we get prices</h1>
      <p className="mt-3 text-base leading-7">
        Card Find compares what Canadian stores are charging for Flesh and Blood,
        Magic: The Gathering, Pokémon and Riftbound singles, so you can see the cheapest copy
        before you buy.
      </p>

      <div className="mt-8 space-y-8 text-sm leading-6">
        <section>
          <h2 className="text-lg font-bold text-white">Stores we check</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {STORES.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <p className="mt-2">
            Not every store carries every game. Each card page lists only the stores that had
            that card when we last checked. Want a store added?{" "}
            <Link href="/contact" className="text-tint-teal hover:text-tint-teal">
              Tell us
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">How often prices update</h2>
          <p className="mt-2">
            We read each store&apos;s public listings on a schedule, at least once a day and
            more often for new and popular sets. Each game page shows when its prices were last
            updated, and warns you if an update is late. Stock can sell out between checks, so
            the store&apos;s own page is always the final word.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">What a price includes</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Prices are in Canadian dollars (CA$), as listed by the store.</li>
            <li>Shipping and taxes are not included.</li>
            <li>
              Tile prices are the cheapest <strong className="text-white">Near Mint</strong> copy
              in stock. Card pages list every condition: NM (Near Mint), LP (Lightly Played),
              MP (Moderately Played), HP (Heavily Played) and DMG (Damaged).
            </li>
            <li>
              Where no Canadian store has a card, we may show the TCGplayer market price in US
              dollars (US$) as a reference. It is not a Canadian offer.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Buying</h2>
          <p className="mt-2">
            We don&apos;t sell cards. The Buy links go straight to the store, and you check out
            with them.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Card data</h2>
          <p className="mt-2">
            Card names, images and set details come from public card databases: the Flesh and
            Blood card database, Scryfall (Magic), TCGdex (Pokémon) and RiftCodex (Riftbound).
          </p>
        </section>
      </div>
    </div>
  );
}
