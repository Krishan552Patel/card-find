import crypto from "node:crypto";

import type { CardCondition } from "./types";

/**
 * Constant-time secret comparison for shared-secret headers.
 *
 * `a !== b` bails at the first differing byte, so response time leaks how much
 * of a guess was correct and a secret can be recovered byte by byte. Lengths
 * are compared first because timingSafeEqual throws on a mismatch — that part
 * does leak length, which is not worth defending for a random token.
 */
export function secretsMatch(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!provided || !expected) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

const CARD_CONDITIONS = new Set<CardCondition>(["NM", "LP", "MP", "HP", "DMG"]);
const ALERT_DIRECTIONS = new Set(["both", "up", "down"]);
const GAME_SLUGS = new Set(["fab", "magic", "pokemon", "riftbound"]);
const ALERT_TRIGGER_TYPES = new Set(["price_threshold", "pct_change", "in_stock", "out_of_stock"]);

export type AlertDirection = "both" | "up" | "down";
export type ParsedGameSlug = "fab" | "magic" | "pokemon" | "riftbound";
export type ParsedAlertTriggerType = "price_threshold" | "pct_change" | "in_stock" | "out_of_stock";

export function parseCardCondition(value: unknown): CardCondition | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase() as CardCondition;
  return CARD_CONDITIONS.has(normalized) ? normalized : null;
}

export function parseAlertDirection(value: unknown): AlertDirection | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return ALERT_DIRECTIONS.has(normalized) ? (normalized as AlertDirection) : null;
}

export function parseGameSlug(value: unknown): ParsedGameSlug | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return GAME_SLUGS.has(normalized) ? (normalized as ParsedGameSlug) : null;
}

export function parseAlertTriggerType(value: unknown): ParsedAlertTriggerType | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return ALERT_TRIGGER_TYPES.has(normalized) ? (normalized as ParsedAlertTriggerType) : null;
}

export function parsePositiveInteger(value: unknown, max = 9999): number | null {
  const numberValue = Number(value);
  if (!Number.isInteger(numberValue) || numberValue < 1 || numberValue > max) {
    return null;
  }
  return numberValue;
}

export function parsePositiveNumber(value: unknown): number | null {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) return null;
  return numberValue;
}

export function parseNonNegativeNumber(value: unknown): number | null {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue < 0) return null;
  return numberValue;
}
