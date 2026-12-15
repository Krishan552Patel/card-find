import type { Metadata } from "next";
import { Suspense } from "react";
import GridControls from "@/components/GridControls";
import SortSelect from "@/components/SortSelect";
import CardFilters from "@/components/CardFilters";
import CardsBrowser from "@/components/CardsBrowser";
import CardGridSkeleton from "@/components/CardGridSkeleton";
import { getCachedBrowse } from "@/lib/browse-cache";


export const metadata: Metadata = {
  title: "Flesh and Blood card prices",
  description: "Browse every Flesh and Blood card and compare prices across Canadian stores.",
};

const PAGE_SIZE = 24;

// Async server component: fetches the page of cards server-side (cached per
// filter combo) and hands them to CardsBrowser as initial data. Rendering this
// inside <Suspense> lets the skeleton stream immediately while Oracle runs, and
// because CardsBrowser receives initialCards it never issues the mount-time
// /api/cards/browse fetch — the grid is in the first HTML payload instead of
// appearing only after hydrate → fetch → render.
async function BrowseResults({
  query,
  sort,
  density,
  view,
  page,
  filterParams,
}: {
  query?: string;
  sort: string;
  density: string;
  view: string;
  page: number;
  filterParams: Record<string, string | undefined>;
}) {
  const { cards, total } = await getCachedBrowse({
    query,
    sort,
    page,
    pageSize: PAGE_SIZE,
    set: filterParams.set,
    rarity: filterParams.rarity,
    foiling: filterParams.foiling,
    edition: filterParams.edition,
    color: filterParams.color,
    class: filterParams.class,
    pitch: filterParams.pitch,
    keyword: filterParams.keyword,
    subtype: filterParams.subtype,
    talent: filterParams.talent,
    fusion: filterParams.fusion,
    specialization: filterParams.specialization,
    artVariation: filterParams.artVariation,
    inStockOnly: filterParams.inStockOnly === "1",
    power: filterParams.power,
    health: filterParams.health,
    cost: filterParams.cost,
    defense: filterParams.defense,
  });

  return (
    <CardsBrowser
      initialCards={cards}
      initialTotal={total}
      searchParams={{ query, sort, density, view, page, ...filterParams }}
    />
  );
}

export default async function CardsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const params = await searchParams;

  const query = params.q;
  const sort = params.sort || "name_asc";
  const density = params.density || "regular";
  const view = params.view || "grid";
  const page = parseInt(params.page || "1", 10);

  // Collect all filter params to pass through to CardsBrowser
  const filterParams: Record<string, string | undefined> = {};
  const filterKeys = [
    "set", "rarity", "foiling", "edition", "color",
    "class", "pitch", "keyword", "subtype", "talent", "fusion", "specialization", "artVariation", "inStockOnly",
    "power", "health", "cost", "defense",
  ];
  for (const key of filterKeys) {
    if (params[key]) filterParams[key] = params[key];
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="mb-6 text-3xl font-bold text-white sm:text-4xl">
        {query ? `Flesh and Blood results for "${query}"` : "Flesh and Blood Card Database"}
      </h1>

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <CardFilters />

        <SortSelect currentSort={sort} />

        <div className="ml-auto">
          <GridControls currentDensity={density} currentView={view} />
        </div>
      </div>

      <Suspense
        key={`${query ?? ""}|${sort}|${page}|${JSON.stringify(filterParams)}`}
        fallback={<CardGridSkeleton />}
      >
        <BrowseResults
          query={query}
          sort={sort}
          density={density}
          view={view}
          page={page}
          filterParams={filterParams}
        />
      </Suspense>
    </div>
  );
}
