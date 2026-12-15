# Card-Find web app

The Next.js app behind [www.card-find.ca](https://www.card-find.ca). For an overview of the project, see the [main README](../README.md).

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- Oracle Autonomous Database through `oracledb` for the catalog, current listings and accounts
- Cloudflare R2 for price-history, trending and search-index JSON
- Auth.js (NextAuth) with email and password sign-in
- Redis through `ioredis` for caching and rate limiting (optional)
- Resend for password-reset and price-alert email, Sentry for error monitoring
- Vitest for unit tests

## Scripts

```bash
npm run dev     # local dev server
npm test        # unit tests (Vitest)
npm run lint    # ESLint
npm run build   # production build
```

Setup and environment variables are in [docs/SETUP.md](../docs/SETUP.md).

## Source map

- `src/app/` – pages and API routes, one folder per route
- `src/components/` – shared UI: card grids, filters, search, price tables and charts
- `src/lib/` – data access and logic; most modules have a `.test.ts` beside them
  - `queries.ts`, `oracle-*.ts` – catalog and price queries
  - `auth-queries.ts`, `oracle-account-queries.ts` – accounts, collections, watchlists, alerts
  - `data/` – readers for the R2 price-history, trending and search files
  - `cache.ts`, `browse-cache.ts`, `redis.ts`, `price-data-version.ts` – caching
- `src/data/` – bundled catalog snapshots for Magic, Pokémon and Riftbound
- `src/app/design-preview/` – a static mock-up of the site's pages used while redesigning (no live data)
