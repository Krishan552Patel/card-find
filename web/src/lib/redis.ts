import Redis from "ioredis";

let client: Redis | null = null;

export function getRedis(): Redis | null {
  if (!process.env.REDIS_URL) return null;

  if (!client) {
    client = new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      // Bound every command so a slow/hung Redis degrades to the DB path
      // (withCache treats the rejection as a miss) instead of stalling the
      // request. Cache reads should never cost more than a few hundred ms.
      commandTimeout: positiveIntEnv("REDIS_COMMAND_TIMEOUT_MS", 400),
      enableReadyCheck: false,
    });
    client.on("error", (err: Error) => {
      console.warn("[Redis] connection error:", err.message);
    });
  }

  return client;
}

function positiveIntEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}
