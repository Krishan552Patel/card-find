# FAB Price Compare Web App

Next.js 16 App Router application for browsing Flesh and Blood cards, comparing Canadian retailer prices, tracking collections and watchlists, and managing price alerts.

## Stack

- Next.js 16, React 19, TypeScript, Tailwind CSS v4
- Oracle Autonomous DB via `oracledb` (catalog, current listings, accounts)
- Cloudflare R2 for price-history, trending, and search-index JSON
- Auth.js/NextAuth credentials auth
- Optional Redis caching via `ioredis`
- Resend email for password reset and alert digests

## Scripts

```bash
npm run dev
npm run lint
npm run build
npm run start
```

## Local Setup

Create `web/.env.local` with the variables from the root `.env.example` (including the Oracle wallet and R2 credentials), then run:

```bash
npm install
npm run dev
```

Catalog, current listings, and account data are read from Oracle Autonomous DB; price-history, trending, and search-index JSON are read from Cloudflare R2. Both are populated by the ingest/scraper workflows — see the repository-root scripts and `.github/workflows/` for how those objects are produced.

## Main Source Areas

- `src/app/` - pages and API routes.
- `src/components/` - shared UI, card browsing, filters, search, watchlist, and chart components.
- `src/lib/queries.ts` - catalog, price, trending, filter, and deck checkout database queries.
- `src/lib/auth-queries.ts` - auth, collection, watchlist, alert, borrowing, and notification queries.
- `src/lib/oracle-*.ts` - Oracle Autonomous DB delegate modules (catalog, current prices, accounts, riftbound prices).
- `src/lib/deck-parser.ts` - shared deck-list parser used by deck import and checkout flows.
