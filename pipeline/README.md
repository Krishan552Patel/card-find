# Data pipeline (overview)

The Card-Find website is only as good as the data behind it. A set of scheduled Python jobs collects retailer listings and card catalogs, matches every listing to the exact card printing it is, and publishes the results the website reads.

The production pipeline is kept private. This folder explains how it works and shows its structure in [`outline.py`](outline.py): the stages, the data that moves between them, and the design decisions, without the implementation.

## Stages

```mermaid
flowchart LR
    A["Catalog sync"] --> C["Match"]
    B["Fetch store listings"] --> N["Normalize"] --> C
    C --> D["Reconcile stock"] --> E["Write current listings"]
    E --> F["Publish history, trending and search files"]
```

1. **Catalog sync.** Each game's card catalog (sets, cards and every printing) comes from a public source for that game. A job checks daily for new sets and rebuilds only when something changed, and it refuses to replace a good catalog with an empty one if the source is down.
2. **Fetch store listings.** Each retailer's public product listings are read page by page. Pages are streamed rather than loaded all at once, so the jobs run in a small amount of memory.
3. **Normalize.** Product titles and variant names are free text that every store writes differently. They are parsed into structured fields: card name, set, collector number, condition, finish (normal or foil), edition and language. Anything that isn't a single card, such as a booster box, is skipped.
4. **Match.** Each normalized listing is matched to one printing in the catalog. Exact identifiers win, then the set and collector number, then the name narrowed by set and finish. A listing that can't be matched with confidence is left out rather than guessed.
5. **Reconcile stock.** If a run saw a store's whole catalogue, a listing that disappeared is marked out of stock. If a run was partial (a page failed or a limit was hit), nothing is marked out of stock; listings that haven't been seen for several days age out instead. A safety check stops a run from marking a large share of a store out of stock at once.
6. **Write current listings.** Matched listings are written to the database in batches, keyed by store and printing.
7. **Publish.** The jobs write daily price snapshots, a trending list of the biggest moves, and a search index as static JSON files in object storage. The website reads those files directly, which keeps its own database load low.

## Design decisions

- **Polite scraping.** Every request identifies the site in its User-Agent and goes through a per-store pacer. The pacer keeps a minimum gap between requests, honours `Retry-After`, and slows down for a store after a rate-limit response. If a store keeps throttling, the run for that store stops early instead of retrying hard.
- **Hot and cold schedules.** Frequently changing listings are refreshed more often than the full catalogue, so the busiest data stays fresh without fetching everything every time.
- **Trustworthy trends.** A single mispriced listing can look like a huge price move. Trending moves are checked against independent market reference prices and against how many stores carry the card, and implausible moves are dropped.
- **Safe failure.** Each job records a heartbeat when it starts and ends, and any problems it finds, so the site's admin page shows stale or failing jobs. Partial data is labelled as partial on the site rather than shown as complete.
- **Idempotent writes.** Running a job twice gives the same result, so a failed run can simply be run again.

## What the website expects

The web app in [`../web`](../web) reads:

- **Database tables:** the card catalog, current listings per store and printing, and job heartbeats
- **Object storage files:** price history per set, trending lists per game, and the search index

Any process that produces those can feed the site.
