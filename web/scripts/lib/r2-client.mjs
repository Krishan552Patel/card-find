import crypto from "node:crypto";

function sha256(value, encoding = "hex") {
  return crypto.createHash("sha256").update(value).digest(encoding);
}

function hmac(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value).digest(encoding);
}

function encodePathSegment(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function canonicalPath(bucket, key = "") {
  const parts = [bucket, ...key.split("/").filter(Boolean)];
  return `/${parts.map(encodePathSegment).join("/")}`;
}

function canonicalQuery(params = {}) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [encodePathSegment(key), encodePathSegment(String(value))])
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

function signingKey(secretAccessKey, dateStamp, region, service) {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, "aws4_request");
}

export class R2Client {
  constructor({ endpoint, bucket, accessKeyId, secretAccessKey }) {
    this.endpoint = endpoint.replace(/\/+$/, "");
    this.bucket = bucket;
    this.accessKeyId = accessKeyId;
    this.secretAccessKey = secretAccessKey;
    this.region = "auto";
    this.service = "s3";
  }

  async request({
    method,
    key = "",
    query = {},
    body = Buffer.alloc(0),
    headers = {},
  }) {
    const endpointUrl = new URL(this.endpoint);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256(body);
    const path = canonicalPath(this.bucket, key);
    const queryString = canonicalQuery(query);

    const signedHeadersObject = {
      host: endpointUrl.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      ...Object.fromEntries(
        Object.entries(headers)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([name, value]) => [name.toLowerCase(), String(value).trim()])
      ),
    };

    const sortedHeaderNames = Object.keys(signedHeadersObject).sort();
    const canonicalHeaders = sortedHeaderNames
      .map((name) => `${name}:${signedHeadersObject[name]}\n`)
      .join("");
    const signedHeaders = sortedHeaderNames.join(";");
    const canonicalRequest = [
      method,
      path,
      queryString,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const scope = `${dateStamp}/${this.region}/${this.service}/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256(canonicalRequest),
    ].join("\n");
    const signature = hmac(
      signingKey(this.secretAccessKey, dateStamp, this.region, this.service),
      stringToSign,
      "hex"
    );

    const authHeader = [
      `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}`,
      `SignedHeaders=${signedHeaders}`,
      `Signature=${signature}`,
    ].join(", ");

    const url = `${this.endpoint}${path}${queryString ? `?${queryString}` : ""}`;
    const response = await fetch(url, {
      method,
      headers: {
        ...signedHeadersObject,
        authorization: authHeader,
      },
      body: method === "GET" || method === "HEAD" ? undefined : body,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`R2 ${method} ${key || this.bucket} failed: ${response.status} ${text}`);
    }

    return response;
  }

  async listPrefix(prefix, maxKeys = 1) {
    const response = await this.request({
      method: "GET",
      query: {
        "list-type": "2",
        prefix,
        "max-keys": maxKeys,
      },
    });
    return response.text();
  }

  async putObject({ key, body, contentType, contentEncoding, metadata = {} }) {
    const headers = {
      "content-length": Buffer.byteLength(body),
      "content-type": contentType,
    };
    if (contentEncoding) headers["content-encoding"] = contentEncoding;
    for (const [name, value] of Object.entries(metadata)) {
      headers[`x-amz-meta-${name.toLowerCase()}`] = value;
    }

    await this.request({
      method: "PUT",
      key,
      body,
      headers,
    });
  }
}

export function createR2ClientFromEnv() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const endpoint =
    process.env.R2_ENDPOINT ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");

  if (!endpoint) throw new Error("R2_ENDPOINT or R2_ACCOUNT_ID is required.");
  if (!process.env.R2_BUCKET) throw new Error("R2_BUCKET is required.");
  if (!process.env.R2_ACCESS_KEY_ID) throw new Error("R2_ACCESS_KEY_ID is required.");
  if (!process.env.R2_SECRET_ACCESS_KEY) throw new Error("R2_SECRET_ACCESS_KEY is required.");

  return new R2Client({
    endpoint,
    bucket: process.env.R2_BUCKET,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  });
}
