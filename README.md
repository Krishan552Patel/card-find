# Card-Find

**Live site: [www.card-find.ca](https://www.card-find.ca)**

Card-Find compares trading card prices across Canadian stores. Collectors can search Flesh and Blood, Magic: The Gathering, Pokémon and Riftbound in one place, see which stores have a card in stock and at what price, and follow price history and trending cards.

![Card-Find homepage](docs/screenshots/homepage.png)

## Features

- **Search and browse** four games' catalogs, down to the exact printing, condition, finish and edition
- **Price comparison:** every store's in-stock price side by side, with a link to buy
- **Price history and trending:** charts per card and a page of the biggest moves, with thinly supported moves flagged
- **Deck checkout:** paste a deck list and get the cheapest way to buy it across stores, shipping included
- **Accounts:** watchlists, collections, a trade binder and email price alerts
- **Works on desktop and mobile**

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
  src/data/     bundled Magic and Pokémon catalog snapshots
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
