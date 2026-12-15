import "server-only";

import crypto from "node:crypto";

const PRICE_DATA_REVALIDATE_SECONDS = 1800;

export function buildR2ObjectKey(path: string) {
  const prefix = (process.env.PRICE_DATA_PREFIX ?? process.env.R2_PREFIX ?? "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  const cleanPath = path.replace(/^\/+/, "");
  return prefix ? `${prefix}/${cleanPath}` : cleanPath;
}

export async function fetchPrivateR2Json<T>(
  key: string,
  cacheTag = "prices",
  options: { cache?: "no-store"; revalidate?: number } = {},
): Promise<T | null> {
  const endpoint = r2Endpoint();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;

  const url = new URL(`${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}/${encodeKey(key)}`);
  const headers = signedR2Headers({
    method: "GET",
    url,
    accessKeyId,
    secretAccessKey,
  });

  const fetchOptions: RequestInit & {
    next?: { revalidate?: number; tags?: string[] };
  } = {
    headers,
  };
  if (options.cache === "no-store") {
    fetchOptions.cache = "no-store";
  } else {
    fetchOptions.next = {
      revalidate: options.revalidate ?? PRICE_DATA_REVALIDATE_SECONDS,
      tags: [cacheTag],
    };
  }

  const response = await fetch(url, fetchOptions);
  if (!response.ok) {
    throw new Error(`Private R2 fetch failed for ${key}: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Upload bytes to a private R2 object. Returns false if R2 is not configured. */
export async function putPrivateR2Object(
  key: string,
  body: Uint8Array<ArrayBuffer>,
  contentType: string,
): Promise<boolean> {
  const endpoint = r2Endpoint();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return false;

  const url = new URL(`${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}/${encodeKey(key)}`);
  const payloadHash = crypto.createHash("sha256").update(body).digest("hex");
  const headers = signedR2Headers({
    method: "PUT",
    url,
    accessKeyId,
    secretAccessKey,
    payloadHash,
    extraHeaders: { "content-type": contentType },
  });

  const response = await fetch(url, { method: "PUT", headers, body, cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Private R2 put failed for ${key}: HTTP ${response.status}`);
  }
  return true;
}

/** Read raw bytes + content-type from a private R2 object. null on 404 / no config. */
export async function fetchPrivateR2Binary(
  key: string,
): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  const endpoint = r2Endpoint();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;

  const url = new URL(`${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}/${encodeKey(key)}`);
  const headers = signedR2Headers({ method: "GET", url, accessKeyId, secretAccessKey });

  const response = await fetch(url, { headers, cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Private R2 binary fetch failed for ${key}: HTTP ${response.status}`);
  }
  return {
    body: await response.arrayBuffer(),
    contentType: response.headers.get("content-type") || "application/octet-stream",
  };
}

/** Best-effort delete of a private R2 object. Swallows errors (cleanup path). */
export async function deletePrivateR2Object(key: string): Promise<void> {
  const endpoint = r2Endpoint();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return;

  const url = new URL(`${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}/${encodeKey(key)}`);
  const headers = signedR2Headers({ method: "DELETE", url, accessKeyId, secretAccessKey });
  try {
    await fetch(url, { method: "DELETE", headers, cache: "no-store" });
  } catch {
    // ponytail: orphaned object is harmless; don't fail the caller over cleanup
  }
}

export function hasPrivateR2Config() {
  return Boolean(
    r2Endpoint()
      && process.env.R2_BUCKET?.trim()
      && process.env.R2_ACCESS_KEY_ID?.trim()
      && process.env.R2_SECRET_ACCESS_KEY?.trim()
  );
}

function r2Endpoint() {
  const explicit = process.env.R2_ENDPOINT?.trim();
  if (explicit) return explicit;
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  return accountId ? `https://${accountId}.r2.cloudflarestorage.com` : null;
}

function signedR2Headers(options: {
  method: string;
  url: URL;
  accessKeyId: string;
  secretAccessKey: string;
  payloadHash?: string;
  extraHeaders?: Record<string, string>;
}) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = options.payloadHash ?? sha256Hex("");
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  // Build the set of headers to sign (lower-cased names), sorted as SigV4 requires.
  const headerMap: Record<string, string> = {
    host: options.url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(options.extraHeaders ?? {}),
  };
  const sortedNames = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedNames.map((name) => `${name}:${headerMap[name]}`).join("\n") + "\n";
  const signedHeaders = sortedNames.join(";");

  const canonicalRequest = [
    options.method,
    options.url.pathname,
    options.url.searchParams.toString(),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const signature = hmacHex(
    signingKey(options.secretAccessKey, dateStamp),
    stringToSign,
  );

  return {
    Authorization:
      `AWS4-HMAC-SHA256 Credential=${options.accessKeyId}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(options.extraHeaders ?? {}),
  };
}

function signingKey(secretAccessKey: string, dateStamp: string) {
  const dateKey = hmacBuffer(`AWS4${secretAccessKey}`, dateStamp);
  const regionKey = hmacBuffer(dateKey, "auto");
  const serviceKey = hmacBuffer(regionKey, "s3");
  return hmacBuffer(serviceKey, "aws4_request");
}

function encodeKey(key: string) {
  return key.split("/").map(encodeURIComponent).join("/");
}

function sha256Hex(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hmacBuffer(key: crypto.BinaryLike, value: string) {
  return crypto.createHmac("sha256", key).update(value).digest();
}

function hmacHex(key: crypto.BinaryLike, value: string) {
  return crypto.createHmac("sha256", key).update(value).digest("hex");
}
