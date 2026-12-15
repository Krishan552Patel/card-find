#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createR2ClientFromEnv } from "./lib/r2-client.mjs";
import { loadLocalEnv } from "./lib/env.mjs";

const DEFAULT_RIFTCODEX_BASE_URL = "https://api.riftcodex.com";
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

const args = process.argv.slice(2);
const command = args[0] ?? "help";
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");

loadLocalEnv(root);

function option(name, fallback = null) {
  const prefix = `${name}=`;
  const value = args.find((arg) => arg.startsWith(prefix));
  return value ? value.slice(prefix.length) : fallback;
}

function flag(name) {
  return args.includes(name);
}

function sanitizePrefix(value) {
  return value
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .filter(Boolean)
    .map((part) => part.replace(/[^A-Za-z0-9._=-]/g, "_"))
    .join("/");
}

function buildUrl(baseUrl, resource, params = {}) {
  const url = new URL(`${baseUrl.replace(/\/+$/, "")}/${resource.replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function fetchPage(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`RiftCodex ${url} failed: ${response.status}`);
  return response.json();
}

async function fetchAll(resource, params = {}) {
  const baseUrl = option("--base-url", process.env.RIFTCODEX_API_BASE_URL || DEFAULT_RIFTCODEX_BASE_URL);
  const first = await fetchPage(buildUrl(baseUrl, resource, { ...params, page: 1, size: PAGE_SIZE }));
  const pages = Math.min(Number(first.pages || 1), MAX_PAGES);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
      fetchPage(buildUrl(baseUrl, resource, { ...params, page: index + 2, size: PAGE_SIZE }))
    )
  );

  return {
    items: [first, ...rest].flatMap((page) => Array.isArray(page.items) ? page.items : []),
    total: Number(first.total || 0),
    pages,
  };
}

function countValues(values) {
  const counts = new Map();
  for (const value of values) {
    if (!value) continue;
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => String(a.value).localeCompare(String(b.value)));
}

function buildIndexes(cards, sets) {
  return {
    sets: sets.map((set) => ({
      value: set.set_id,
      label: set.name,
      count: cards.filter((card) => card.set?.set_id === set.set_id).length,
    })),
    rarities: countValues(cards.map((card) => card.classification?.rarity)),
    types: countValues(cards.map((card) => card.classification?.type)),
    domains: countValues(cards.flatMap((card) => card.classification?.domain || [])),
    tags: countValues(cards.flatMap((card) => card.tags || [])),
  };
}

function cardObjectKey(card) {
  const id = String(card.riftbound_id || card.id || "unknown-card")
    .toLowerCase()
    .replace(/[^a-z0-9._=-]/g, "_");
  return `${id}.json`;
}

async function loadCatalog() {
  const [setsResult, cardsResult] = await Promise.all([
    fetchAll("/sets"),
    fetchAll("/cards", { sort: "collector_number", dir: 1 }),
  ]);
  const sets = setsResult.items;
  const cards = cardsResult.items;

  return {
    manifest: {
      generated_at: new Date().toISOString(),
      source: "https://api.riftcodex.com",
      sets: sets.length,
      cards: cards.length,
      note: "Catalog snapshot only. Store prices and user data live in Oracle Autonomous DB.",
    },
    sets,
    cards,
    indexes: buildIndexes(cards, sets),
  };
}

async function putJson(r2, key, value) {
  const body = Buffer.from(JSON.stringify(value, null, 2), "utf8");
  await r2.putObject({
    key,
    body,
    contentType: "application/json",
    metadata: {
      source: "riftcodex",
    },
  });
  return body.length;
}

async function plan() {
  const catalog = await loadCatalog();
  const prefix = sanitizePrefix(option("--prefix", process.env.R2_PREFIX || "price-compare"));
  const baseKey = `${prefix}/riftbound/catalog`;

  console.table({
    sets: catalog.sets.length,
    cards: catalog.cards.length,
    baseKey,
    cardObjects: flag("--card-objects") ? catalog.cards.length : 0,
  });
  console.log("Planned objects:");
  console.log(`- ${baseKey}/manifest.json`);
  console.log(`- ${baseKey}/sets.json`);
  console.log(`- ${baseKey}/cards/all.json`);
  console.log(`- ${baseKey}/indexes.json`);
  if (flag("--card-objects")) console.log(`- ${baseKey}/cards/by-id/*.json (${catalog.cards.length} objects)`);
}

async function sync() {
  const catalog = await loadCatalog();
  const r2 = createR2ClientFromEnv();
  const prefix = sanitizePrefix(option("--prefix", process.env.R2_PREFIX || "price-compare"));
  const baseKey = `${prefix}/riftbound/catalog`;
  const uploaded = [];

  uploaded.push([`${baseKey}/manifest.json`, await putJson(r2, `${baseKey}/manifest.json`, catalog.manifest)]);
  uploaded.push([`${baseKey}/sets.json`, await putJson(r2, `${baseKey}/sets.json`, catalog.sets)]);
  uploaded.push([`${baseKey}/cards/all.json`, await putJson(r2, `${baseKey}/cards/all.json`, catalog.cards)]);
  uploaded.push([`${baseKey}/indexes.json`, await putJson(r2, `${baseKey}/indexes.json`, catalog.indexes)]);

  if (flag("--card-objects")) {
    for (const card of catalog.cards) {
      const key = `${baseKey}/cards/by-id/${cardObjectKey(card)}`;
      uploaded.push([key, await putJson(r2, key, card)]);
    }
  }

  console.log(`Uploaded ${uploaded.length} object(s) to R2.`);
  console.table(uploaded.slice(0, 12).map(([key, bytes]) => ({ key, bytes })));
  if (uploaded.length > 12) console.log(`...and ${uploaded.length - 12} more.`);
}

function help() {
  console.log(`
Usage:
  node scripts/riftbound-r2-sync.mjs plan
  node scripts/riftbound-r2-sync.mjs plan --card-objects
  node scripts/riftbound-r2-sync.mjs sync
  node scripts/riftbound-r2-sync.mjs sync --card-objects

Required for sync:
  R2_BUCKET
  R2_ACCESS_KEY_ID
  R2_SECRET_ACCESS_KEY
  R2_ACCOUNT_ID or R2_ENDPOINT

Optional:
  R2_PREFIX=price-compare
  RIFTCODEX_API_BASE_URL=https://api.riftcodex.com

This stores catalog JSON only. Do not store R2 write keys in the browser.
Oracle Autonomous DB holds users, collections, alerts, and live/store price rows.
`);
}

switch (command) {
  case "plan":
    await plan();
    break;
  case "sync":
    await sync();
    break;
  case "help":
  default:
    help();
    if (command !== "help") process.exitCode = 1;
}
