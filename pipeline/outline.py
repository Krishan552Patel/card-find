"""Structure of the Card-Find data pipeline.

This file shows the stages, the data passed between them and how a run fits
together. The function bodies are intentionally left out: the production
implementation is private. See README.md in this folder for how each stage
works.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Iterable, Iterator, Optional


class Game(str, Enum):
    FAB = "fab"
    MAGIC = "magic"
    POKEMON = "pokemon"
    RIFTBOUND = "riftbound"


class Finish(str, Enum):
    NORMAL = "normal"
    FOIL = "foil"


# --- Data passed between stages -------------------------------------------


@dataclass(frozen=True)
class Printing:
    """One printing of a card in the catalog: the unit prices are tracked at."""

    printing_id: str
    game: Game
    card_name: str
    set_code: str
    collector_number: str
    finish: Finish


@dataclass(frozen=True)
class RawListing:
    """A store's product variant exactly as fetched: free-text title and options."""

    store: str
    product_id: str
    variant_id: str
    title: str
    variant_title: str
    price_cents: int
    in_stock: bool
    url: str


@dataclass(frozen=True)
class NormalizedListing:
    """A raw listing parsed into structured fields."""

    raw: RawListing
    card_name: str
    set_code: Optional[str]
    collector_number: Optional[str]
    condition: str  # e.g. "NM", "LP", "MP"
    finish: Finish
    language: str = "en"


@dataclass(frozen=True)
class MatchedListing:
    """A normalized listing tied to exactly one catalog printing."""

    listing: NormalizedListing
    printing: Printing


@dataclass
class StoreRunReport:
    """What one run saw for one store; decides how stock is reconciled."""

    store: str
    pages_fetched: int = 0
    feed_complete: bool = False
    feed_capped: bool = False
    unmatched: int = 0
    errors: list[str] = field(default_factory=list)


# --- Stages ---------------------------------------------------------------


class Pacer:
    """Per-store request pacing: minimum gap, Retry-After, back-off on 429/503."""

    def wait(self, host: str) -> None: ...

    def record_response(self, host: str, status: int, retry_after: Optional[float]) -> None: ...

    def budget_exhausted(self, host: str) -> bool: ...


def sync_catalog(game: Game) -> list[Printing]:
    """Refresh a game's catalog from its public source when a new set appears."""
    ...


def fetch_store_listings(store: str, pacer: Pacer, report: StoreRunReport) -> Iterator[RawListing]:
    """Stream a store's public product listings page by page."""
    ...


def normalize(raw: RawListing, game: Game) -> Optional[NormalizedListing]:
    """Parse title and variant text into fields; None for non-single products."""
    ...


def match(listing: NormalizedListing, catalog: "CatalogIndex") -> Optional[MatchedListing]:
    """Match to one printing: identifiers, then set + number, then name + set + finish."""
    ...


class CatalogIndex:
    """Lookup tables over a game's printings, built once per run."""

    def __init__(self, printings: Iterable[Printing]) -> None: ...


def reconcile_stock(store: str, seen: set[str], report: StoreRunReport, now: datetime) -> None:
    """Mark vanished listings out of stock only after a complete run, with a safety limit."""
    ...


def write_current_listings(listings: Iterable[MatchedListing]) -> int:
    """Upsert matched listings in batches, keyed by store and printing."""
    ...


def publish_history_and_trending(game: Game, day: datetime) -> None:
    """Write daily snapshots and trending moves (after plausibility checks) to object storage."""
    ...


def publish_search_index(game: Game) -> None:
    """Rebuild the search index file the website loads."""
    ...


def record_heartbeat(job: str, status: str, detail: str = "") -> None:
    """Record job start, end and problems for the admin page."""
    ...


# --- One run ----------------------------------------------------------------


def run(game: Game, stores: list[str]) -> None:
    """Scrape every store for one game and publish the results."""
    record_heartbeat(f"scrape-{game.value}", "started")
    catalog = CatalogIndex(sync_catalog(game))
    pacer = Pacer()

    for store in stores:
        report = StoreRunReport(store=store)
        seen: set[str] = set()
        matched: list[MatchedListing] = []

        for raw in fetch_store_listings(store, pacer, report):
            seen.add(raw.variant_id)
            normalized = normalize(raw, game)
            if normalized is None:
                continue
            hit = match(normalized, catalog)
            if hit is None:
                report.unmatched += 1
                continue
            matched.append(hit)

        write_current_listings(matched)
        reconcile_stock(store, seen, report, datetime.now())

    publish_history_and_trending(game, datetime.now())
    publish_search_index(game)
    record_heartbeat(f"scrape-{game.value}", "finished")
