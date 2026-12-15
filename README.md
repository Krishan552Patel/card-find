# Card-Find

**Live site: [www.card-find.ca](https://www.card-find.ca)**

[![CI](https://github.com/Krishan552Patel/card-find/actions/workflows/ci.yml/badge.svg)](https://github.com/Krishan552Patel/card-find/actions/workflows/ci.yml)

Card-Find compares trading card prices across Canadian stores. Collectors can search Flesh and Blood, Magic: The Gathering, Pokémon and Riftbound in one place, see which stores have a card in stock and at what price, and follow price history and trending cards.

![Card-Find homepage](docs/screenshots/homepage.png)

## Features

- **Search and browse** four games' catalogs, down to the exact printing, condition, finish and edition
- **Price comparison:** every store's in-stock price side by side, with a link to buy
- **Price history and trending:** charts per card and a page of the biggest moves, with thinly supported moves flagged
- **Deck checkout:** paste a deck list and get the cheapest way to buy it across stores, shipping included
- **Accounts:** watchlists, collections, a trade binder and email price alerts
- **Works on desktop and mobile**

## What I Built

I designed, built and run Card-Find on my own, from February 2026 to today: the web app, the database design, the data pipeline that collects and matches store prices, the hosting and the monitoring.

- **Scale:** about 138,000 cards across 4 games, with prices from 3 Canadian stores refreshed several times a day
- **Web app:** about 46,000 lines of TypeScript, with 146 unit tests on the pricing, search, caching and parsing logic
- **Data pipeline:** Python jobs on a home server that fetch store listings, match each one to an exact card printing, and publish prices, history and trending data (described in [pipeline/README.md](pipeline/README.md))

## Tech Stack

| Area | Tools |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | Next.js route handlers and server components, NextAuth |
| Data | Oracle Autonomous Database; Cloudflare R2 for price-history, trending and search files |
| Caching | Redis plus in-process caches |
| Data pipeline | Python jobs on a self-hosted scheduler ([overview](pipeline/README.md)) |
| Email and monitoring | Resend, Sentry |
| Hosting | Vercel, Cloudflare DNS |
| Testing | Vitest |

## Architecture

```mermaid
flowchart LR
    A["Store listings and card catalogs"] --> B["Python data pipeline"]
    B --> C["Oracle: catalog, listings, accounts"]
    B --> D["R2: price history, trending, search index"]
    C --> E["Next.js app on Vercel"]
    D --> E
    R["Redis cache"] <--> E
    E --> F["Collectors on card-find.ca"]
```

- **Read-heavy pages stay cheap.** Price history, trending and search come from static JSON files in R2, not database queries. Hot database reads are cached in Redis and in memory, and price cache keys carry a data version, so new prices replace cached ones within minutes of a scrape finishing.
- **The pipeline and the site are separate.** Scheduled jobs collect and match store listings and write them to the database and R2; the site only reads. How the pipeline works is described in [pipeline/README.md](pipeline/README.md). Its code is private.

## Hard Problems and Trade-offs

**Matching store listings to the right card.** Stores write product titles by hand and every store does it differently, while one card can have a dozen printings that differ only by set, finish or edition. The pipeline parses each title into structured fields and matches on the strongest evidence first: exact identifiers, then set and collector number, then name narrowed by set and finish. When it isn't confident, it leaves the listing out, because a wrong price on the wrong printing is worse than a missing one.

**Running the pipeline in 2 GB of memory.** Loading a full Magic catalog and a store's whole feed at once ran the home server out of memory. The jobs now stream store pages one at a time and load a trimmed version of the catalog that holds only what matching needs.

**Keeping hosting costs low.** Serverless functions are billed by use, so the busiest pages avoid the database. Price history, trending and search are precomputed into static JSON files in object storage. Database reads are cached per filter combination. Price caches carry a data version, so they can be cached for hours yet still refresh within minutes of new prices arriving.

**Not trusting a single listing.** One mispriced or mismatched product can look like a card's price doubling overnight. Where independent market reference prices exist, trending moves are checked against them, and moves that rest on a single store's listing are flagged on the site and kept off the homepage.

**Partial data.** A store's site can fail halfway through a scrape. If the pipeline treated every missing listing as sold out, a single failed page would wipe out real stock. Listings are only marked out of stock after a complete run, with a limit on how much one run can change, and partial coverage is labelled on the site.

**Smaller trade-offs, documented in the code:**

- Deck checkout tries every combination of stores, because with only a handful of stores that is instant and always finds the true cheapest basket ([`basket-optimizer.ts`](web/src/lib/basket-optimizer.ts)).
- Rate limiting uses Redis, with an in-memory fallback that is knowingly weaker on serverless, where each instance keeps its own count ([`rate-limit.ts`](web/src/lib/rate-limit.ts)).
- Shared-secret checks use constant-time comparison so response timing doesn't leak the secret ([`request-validation.ts`](web/src/lib/request-validation.ts)).

## Code Tour

Good places to start reading:

| File | What it does |
| --- | --- |
| [`web/src/lib/basket-optimizer.ts`](web/src/lib/basket-optimizer.ts) | Finds the cheapest set of stores to buy a whole deck from, shipping included |
| [`web/src/lib/trend-trust.ts`](web/src/lib/trend-trust.ts) | Flags trending moves that rest on a single store's listing |
| [`web/src/lib/fuzzy-name-match.ts`](web/src/lib/fuzzy-name-match.ts) | Typo-tolerant card name search |
| [`web/src/lib/deck-parser.ts`](web/src/lib/deck-parser.ts) | Parses pasted deck lists into cards and quantities |
| [`web/src/lib/browse-cache.ts`](web/src/lib/browse-cache.ts) | Shared cache so each filter combination hits the database once an hour |
| [`web/src/lib/rate-limit.ts`](web/src/lib/rate-limit.ts) | Redis-backed rate limiting with an in-memory fallback |
| [`web/src/lib/request-validation.ts`](web/src/lib/request-validation.ts) | Input validation and constant-time secret checks |
| [`web/src/lib/sentry-scrub.ts`](web/src/lib/sentry-scrub.ts) | Strips secrets and personal data before errors reach Sentry |
| [`pipeline/outline.py`](pipeline/outline.py) | The data pipeline's stages and data model |

## Screenshots

**Card page:** every printing, in-stock prices from each store with the lowest marked, and price history.

![Card page](docs/screenshots/card.png)

**Trending:** biggest moves over a chosen window, with single-store moves flagged.

![Trending](docs/screenshots/trending.png)

| Choose a game | Mobile |
| --- | --- |
| ![Games](docs/screenshots/games.png) | ![Mobile](docs/screenshots/mobile.png) |

## Repository Layout

```
web/            Next.js app
  src/app/      pages and API routes
  src/components/  UI components
  src/lib/      data access, caching, search, pricing logic (with tests)
  src/data/     bundled Magic, Pokémon and Riftbound catalog snapshots
pipeline/       how the data pipeline works, with an outline of its structure
docs/           setup notes and screenshots
```

## Running Locally

```bash
cd web
npm install
npm run dev
```

The app needs a database and storage bucket to show data. See [docs/SETUP.md](docs/SETUP.md).

## Notes

- **History:** this public repository is a single snapshot of a private repository that has been in daily development since February 2026. The data pipeline's code is kept private.
- **Size:** the clone is large (about 60 MB) because the Magic catalog snapshot in `web/src/data/` is bundled with the app. Scryfall, the Magic data source, has no single request that returns every card, so a weekly snapshot is much faster than paging through its API at runtime.
- **License:** all rights reserved. The code is shared so it can be read and reviewed, not reused.
