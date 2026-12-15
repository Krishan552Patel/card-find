import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { Pool as OraclePool } from "oracledb";

export type OracleDbModule = typeof import("oracledb");

let oracleDbModule: OracleDbModule | null = null;
let preparedWalletDir: Promise<string> | null = null;
let oraclePool: Promise<OraclePool> | null = null;

const REQUIRED_WALLET_FILE_ENV: Record<string, string> = {
  "tnsnames.ora": "ORACLE_WALLET_TNSNAMES_B64",
  "sqlnet.ora": "ORACLE_WALLET_SQLNET_B64",
  "cwallet.sso": "ORACLE_WALLET_CWALLET_B64",
};

const OPTIONAL_WALLET_FILE_ENV: Record<string, string> = {
  "ewallet.pem": "ORACLE_WALLET_EWALLET_PEM_B64",
  "ewallet.p12": "ORACLE_WALLET_EWALLET_P12_B64",
  "keystore.jks": "ORACLE_WALLET_KEYSTORE_JKS_B64",
  "truststore.jks": "ORACLE_WALLET_TRUSTSTORE_JKS_B64",
  "ojdbc.properties": "ORACLE_WALLET_OJDBC_PROPERTIES_B64",
};

/**
 * Returns a pooled Oracle connection. Call sites use the usual
 * `try { ... } finally { await connection.close(); }` shape — on a pooled
 * connection `close()` releases it back to the pool rather than tearing down
 * the TLS + wallet handshake, so repeated queries (and the several queries a
 * single page render issues) reuse warm connections instead of reconnecting.
 */
export async function getOracleConnection() {
  const pool = await getOraclePool();
  return pool.getConnection();
}

/**
 * Lazily creates a single shared connection pool per worker/instance.
 *
 * Tuned for serverless: `poolMin: 0` + `poolTimeout` means idle instances hold
 * no DB connections (Oracle Autonomous has a finite connection budget), while a
 * warm instance reuses connections across requests. `poolMax` is intentionally
 * small and env-tunable so concurrent instances don't exhaust the DB.
 */
async function getOraclePool(): Promise<OraclePool> {
  if (!oraclePool) {
    oraclePool = (async () => {
      const oracledb = await getOracleDbModule();
      const walletDir = await getOracleWalletDir();
      return oracledb.createPool({
        user: requiredEnv("ORACLE_USER"),
        password: requiredEnv("ORACLE_PASSWORD"),
        connectString: requiredEnv("ORACLE_CONNECT_STRING"),
        configDir: walletDir,
        walletLocation: walletDir,
        walletPassword: process.env.ORACLE_WALLET_PASSWORD || undefined,
        poolMin: 0,
        poolMax: positiveIntEnv("ORACLE_POOL_MAX", 4),
        poolIncrement: 1,
        poolTimeout: positiveIntEnv("ORACLE_POOL_TIMEOUT", 60),
        // Fail fast instead of burning the whole serverless budget on a cold
        // connect. The wallet's TNS descriptor carries retry_count=20/retry_delay=3
        // (~60s of reconnect attempts); without a tight cap a hiccupy first
        // mTLS handshake on a cold instance stalls the request to ~30s and 500s.
        // 12s is comfortably above a healthy cold connect (~2-5s) but lets a
        // stalled one bail quickly so stale-while-revalidate can serve and the
        // next request warms the pool.
        queueTimeout: positiveIntEnv("ORACLE_POOL_QUEUE_TIMEOUT_MS", 12_000),
      });
    })().catch((error) => {
      // Reset so the next caller can retry instead of being stuck with a
      // permanently-rejected promise.
      oraclePool = null;
      throw error;
    });
  }
  return oraclePool;
}

export async function getOracleDbModule() {
  if (!oracleDbModule) {
    const imported = await import("oracledb");
    oracleDbModule = (imported.default ?? imported) as OracleDbModule;
    // Return CLOB columns as plain strings rather than Lob stream objects.
    // Several queries read short CLOBs directly (e.g. `raw_tags` repurposed as
    // the Magic/Pokémon finish); without this they stringify to "[object Object]".
    oracleDbModule.fetchAsString = [oracleDbModule.CLOB];
  }
  return oracleDbModule;
}

async function getOracleWalletDir() {
  const explicitDir = process.env.ORACLE_WALLET_DIR || process.env.TNS_ADMIN;
  if (explicitDir) return explicitDir;

  if (!preparedWalletDir) {
    preparedWalletDir = writeWalletFilesFromEnv();
  }
  return preparedWalletDir;
}

async function writeWalletFilesFromEnv() {
  const missing = Object.values(REQUIRED_WALLET_FILE_ENV).filter((envName) => {
    return !process.env[envName]?.trim();
  });
  if (missing.length > 0) {
    throw new Error(
      "ORACLE_WALLET_DIR/TNS_ADMIN is required unless wallet file base64 env vars are configured: " +
        missing.join(", ")
    );
  }

  const walletDir = path.join(os.tmpdir(), "price-compare-oracle-wallet");
  await fs.mkdir(walletDir, { recursive: true });

  await Promise.all(
    Object.entries({
      ...REQUIRED_WALLET_FILE_ENV,
      ...OPTIONAL_WALLET_FILE_ENV,
    }).flatMap(([filename, envName]) => {
      const value = process.env[envName]?.trim();
      if (!value) return [];
      return [writeWalletFile(walletDir, filename, value)];
    })
  );

  return walletDir;
}

async function writeWalletFile(walletDir: string, filename: string, value: string) {
  await fs.writeFile(path.join(walletDir, filename), Buffer.from(value, "base64"));
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function positiveIntEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}
