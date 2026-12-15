import { getRedis } from "./redis";

interface Bucket {
  count: number;
  resetAt: number;
}

// Per-instance fallback, used only when Redis is absent or erroring. On its own
// this is a weak control: every serverless instance keeps its own Map, so the
// effective limit is (instances x limit) and a cold start wipes it. It exists so
// local dev and a Redis outage still get *some* throttling rather than none.
const buckets = new Map<string, Bucket>();

/**
 * Best-effort client IP.
 *
 * `x-forwarded-for` is the conventional header but its leftmost value is the
 * classic client-controlled position — if anything upstream appends rather than
 * overwrites, a caller can mint a fresh identity per request and walk straight
 * through any per-IP limit. Vercel's own `x-vercel-forwarded-for` is set at the
 * edge and cannot be spoofed by the client, so prefer it and treat XFF as the
 * last resort rather than the first choice.
 */
export function getClientIp(
  req: { headers?: { get(name: string): string | null } } | null | undefined
): string {
  // Callers include Auth.js, which hands `authorize` a request this code does
  // not own. A throw here would surface as a failed sign-in for everybody, so
  // an unusable request degrades to one shared bucket instead.
  const headers = req?.headers;
  if (typeof headers?.get !== "function") return "unknown";

  const trusted = headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip");
  if (trusted?.trim()) return trusted.split(",")[0].trim();

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor?.trim()) return forwardedFor.split(",")[0].trim();

  return "unknown";
}

/**
 * Returns false when the caller has exhausted `limit` requests in `windowMs`.
 *
 * Counters live in Redis so every serverless instance shares one budget. If
 * Redis is unreachable the call degrades to the in-memory bucket above rather
 * than failing open entirely — a degraded limit beats no limit on the auth
 * routes this guards.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  const redis = getRedis();

  if (redis) {
    try {
      const redisKey = `ratelimit:${key}`;
      // INCR and PTTL in one round trip. A brand-new key reports pttl -1 (no
      // expiry set), which is also how a key looks if a previous PEXPIRE was
      // lost — handling both the same way means a counter can never get stuck
      // permanently high and lock somebody out for good.
      const result = await redis.multi().incr(redisKey).pttl(redisKey).exec();
      const count = Number(result?.[0]?.[1] ?? 0);
      const pttl = Number(result?.[1]?.[1] ?? -1);

      if (count > 0) {
        if (pttl < 0) await redis.pexpire(redisKey, windowMs);
        return count <= limit;
      }
    } catch {
      // Fall through to the in-memory bucket.
    }
  }

  return checkRateLimitInMemory(key, limit, windowMs);
}

function checkRateLimitInMemory(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (bucket.count >= limit) return false;
  bucket.count += 1;

  if (buckets.size > 1000) {
    for (const [bucketKey, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(bucketKey);
    }
  }

  return true;
}
