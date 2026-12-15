# Running Card-Find locally

This covers the web app in `web/`. The data pipeline that fills the database is private; [pipeline/README.md](../pipeline/README.md) explains how it works and what the site expects from it.

## Requirements

- Node.js 20 or newer
- An Oracle Autonomous Database with its wallet
- A Cloudflare R2 bucket for the price-history, trending and search-index files
- Optional: Redis for caching, Resend for email, Sentry for error monitoring

## Steps

1. Install dependencies:

   ```bash
   cd web
   npm install
   ```

2. Copy `.env.example` from the repository root to `web/.env.local` and fill in the database, wallet and R2 values. Without a populated database the pages load but show no cards or prices.

3. Run the app:

   ```bash
   npm run dev
   ```

   Then open http://localhost:3000.

## Useful commands

```bash
npm run lint
npm test
npm run build
```

## Where data comes from

| Data | Source |
| --- | --- |
| Card catalog | Oracle tables, plus bundled snapshots in `web/src/data/` for Magic and Pokémon |
| Current store listings | Oracle, written by the pipeline |
| Price history and trending | JSON files in R2, written by the pipeline |
| Search index | JSON file in R2, written by the pipeline |
| Riftbound card details | The public RiftCodex API |
| Accounts, watchlists, collections and alerts | Oracle, written by the web app |
