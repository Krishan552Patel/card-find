import "server-only";
import { Resend } from "resend";
import * as Sentry from "@sentry/nextjs";

// Transactional email via Resend (https://resend.com). Server-only: this module
// holds the RESEND_API_KEY and must never be imported into a client component.
//
// The Resend client is created lazily at call time so the module can be imported
// at build time without the env being present.
function getResend(): Resend {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured.");
  return new Resend(apiKey);
}

// Canonical public URL for links inside emails. Prefer the explicit public site
// URL; fall back to NEXTAUTH_URL (legacy) then localhost for dev.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  process.env.NEXTAUTH_URL?.trim() ||
  "http://localhost:3000";

const BRAND_NAME = "Card-Find";
const ACCENT = "#ef4444";

// ── Helpers ─────────────────────────────────────────────────────

/** Mask a recipient for logs: "a***@example.com". Never log full addresses. */
function redactEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

/** Escape user/catalog-derived text before interpolating into email HTML. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;"
  );
}

/** Wrap inner HTML in the shared card-find.ca branded shell. */
function emailLayout(innerHtml: string): string {
  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;color:#e5e7eb;background:#111827;padding:32px;border-radius:12px">
    <a href="${SITE_URL}" style="text-decoration:none">
      <h1 style="color:${ACCENT};font-size:24px;margin:0 0 20px">${BRAND_NAME}</h1>
    </a>
    ${innerHtml}
    <hr style="border:none;border-top:1px solid #374151;margin:28px 0 16px" />
    <p style="font-size:12px;color:#6b7280;margin:0">
      <a href="${SITE_URL}" style="color:${ACCENT};text-decoration:none">card-find.ca</a>
      &nbsp;·&nbsp; Canadian trading-card price comparison
    </p>
  </div>`;
}

function ctaButton(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold">${label}</a>`;
}

// ── Core sender ─────────────────────────────────────────────────

export interface TransactionalEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Send one transactional email through Resend. Throws on misconfiguration or a
 * non-2xx response. Failures are logged with the recipient masked (never the API
 * key or raw payload) and reported to Sentry.
 */
export async function sendTransactionalEmail({ to, subject, html, text }: TransactionalEmail): Promise<void> {
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!from) throw new Error("RESEND_FROM_EMAIL is not configured.");
  const resend = getResend(); // throws if RESEND_API_KEY is missing

  let result: Awaited<ReturnType<Resend["emails"]["send"]>>;
  try {
    result = await resend.emails.send({ from, to, subject, html, text });
  } catch (err) {
    console.error("[email] resend request failed", { subject, to: redactEmail(to) });
    Sentry.captureException(err, { tags: { scope: "email" }, extra: { subject } });
    throw err;
  }

  if (result.error) {
    // Resend returns { data, error }; error carries a name/message (not secrets).
    console.error("[email] resend send failed", { subject, to: redactEmail(to) });
    const err = new Error(`Resend send failed: ${result.error.message}`);
    Sentry.captureException(err, { tags: { scope: "email" }, extra: { subject, name: result.error.name } });
    throw err;
  }
}

// ── Email Verification ──────────────────────────────────────────

export async function sendVerificationEmail(to: string, rawToken: string): Promise<void> {
  const verifyUrl = `${SITE_URL}/api/auth/verify-email?token=${rawToken}`;
  const html = emailLayout(`
    <p style="margin:0 0 16px">Thanks for signing up! Please verify your email address to unlock all features.</p>
    <p style="margin:0 0 20px">${ctaButton(verifyUrl, "Verify Email")}</p>
    <p style="font-size:13px;color:#6b7280;margin:0">This link expires in 24 hours. If you didn't create an account, you can safely ignore this email.</p>
  `);
  const text = [
    `${BRAND_NAME} — verify your email`,
    "",
    "Thanks for signing up! Verify your email address by opening the link below:",
    verifyUrl,
    "",
    "This link expires in 24 hours. If you didn't create an account, you can safely ignore this email.",
    "",
    "card-find.ca",
  ].join("\n");
  await sendTransactionalEmail({ to, subject: `Verify your ${BRAND_NAME} email`, html, text });
}

// ── Password Reset ──────────────────────────────────────────────

export async function sendPasswordResetEmail({ to, resetUrl }: { to: string; resetUrl: string }): Promise<void> {
  const html = emailLayout(`
    <p style="margin:0 0 16px">We received a request to reset your ${BRAND_NAME} password.</p>
    <p style="margin:0 0 20px">${ctaButton(resetUrl, "Reset Password")}</p>
    <p style="font-size:13px;color:#6b7280;margin:0">This link expires in 1 hour. If you didn't request this, you can safely ignore this email — your password won't change.</p>
  `);
  const text = [
    `${BRAND_NAME} — reset your password`,
    "",
    "We received a request to reset your password. Open the link below to choose a new one:",
    resetUrl,
    "",
    "This link expires in 1 hour. If you didn't request this, you can safely ignore this email.",
    "",
    "card-find.ca",
  ].join("\n");
  await sendTransactionalEmail({ to, subject: `Reset your ${BRAND_NAME} password`, html, text });
}

// ── Single-card Price Alert ─────────────────────────────────────

/**
 * Send a single-card price-alert email. The daily cron batches alerts into
 * sendAlertDigest() instead; this is a building block for one-off sends.
 */
export async function sendPriceAlertEmail({
  to,
  cardName,
  targetPrice,
  currentPrice,
  cardUrl,
}: {
  to: string;
  cardName: string;
  targetPrice: number;
  currentPrice: number;
  cardUrl: string;
}): Promise<void> {
  const safeName = escapeHtml(cardName);
  const html = emailLayout(`
    <h2 style="color:#fff;font-size:18px;font-weight:600;margin:0 0 16px">Price alert triggered</h2>
    <p style="margin:0 0 16px">
      <a href="${cardUrl}" style="color:${ACCENT};text-decoration:none;font-weight:600">${safeName}</a>
      has hit your alert threshold.
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin:0 0 20px">
      <tr style="border-bottom:1px solid #374151">
        <td style="padding:8px 0;color:#9ca3af">Current price</td>
        <td style="padding:8px 0;text-align:right;font-weight:bold;color:#fff">CA$${currentPrice.toFixed(2)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;color:#9ca3af">Your target</td>
        <td style="padding:8px 0;text-align:right;color:#e5e7eb">CA$${targetPrice.toFixed(2)}</td>
      </tr>
    </table>
    <p style="margin:0">${ctaButton(cardUrl, "View card")}</p>
  `);
  const text = [
    `${BRAND_NAME} price alert: ${cardName}`,
    "",
    `${cardName} has hit your alert threshold.`,
    `Current price: CA$${currentPrice.toFixed(2)}`,
    `Your target:   CA$${targetPrice.toFixed(2)}`,
    "",
    `View card: ${cardUrl}`,
    "",
    "card-find.ca",
  ].join("\n");
  await sendTransactionalEmail({ to, subject: `Price alert: ${cardName}`, html, text });
}

// ── Daily Price Alert Digest ────────────────────────────────────

export interface AlertDigestItem {
  cardName: string;
  imageUrl: string | null;
  oldPrice: number;
  newPrice: number;
  changeAbs: number;
  changePct: number;
  direction: "up" | "down";
  cardUrl: string;
  /** For stock-based alerts: "Back in stock" / "Now out of stock". */
  triggerLabel?: string;
}

function digestRowHtml(item: AlertDigestItem): string {
  const safeName = escapeHtml(item.cardName);
  // Stock-based alerts get a status label instead of a price-change column.
  if (item.triggerLabel) {
    const labelColor = item.triggerLabel.toLowerCase().includes("out") ? "#f87171" : "#4ade80";
    return `
      <tr style="border-bottom:1px solid #374151">
        <td style="padding:12px 8px"><a href="${item.cardUrl}" style="color:#f87171;text-decoration:none;font-weight:600">${safeName}</a></td>
        <td style="padding:12px 8px;color:#9ca3af" colspan="2">CA$${item.newPrice.toFixed(2)}</td>
        <td style="padding:12px 8px;font-weight:bold;color:${labelColor}">${escapeHtml(item.triggerLabel)}</td>
      </tr>`;
  }
  const arrow = item.direction === "up" ? "↑" : "↓";
  const color = item.direction === "up" ? "#4ade80" : "#f87171";
  return `
      <tr style="border-bottom:1px solid #374151">
        <td style="padding:12px 8px"><a href="${item.cardUrl}" style="color:#f87171;text-decoration:none;font-weight:600">${safeName}</a></td>
        <td style="padding:12px 8px;color:#9ca3af">CA$${item.oldPrice.toFixed(2)}</td>
        <td style="padding:12px 8px;font-weight:bold;color:#fff">CA$${item.newPrice.toFixed(2)}</td>
        <td style="padding:12px 8px;font-weight:bold;color:${color}">${arrow} CA$${item.changeAbs.toFixed(2)} (${item.changePct > 0 ? "+" : ""}${item.changePct.toFixed(1)}%)</td>
      </tr>`;
}

function digestRowText(item: AlertDigestItem): string {
  if (item.triggerLabel) {
    return `- ${item.cardName}: CA$${item.newPrice.toFixed(2)} — ${item.triggerLabel}`;
  }
  const arrow = item.direction === "up" ? "↑" : "↓";
  const sign = item.changePct > 0 ? "+" : "";
  return `- ${item.cardName}: CA$${item.oldPrice.toFixed(2)} → CA$${item.newPrice.toFixed(2)} (${arrow} CA$${item.changeAbs.toFixed(2)}, ${sign}${item.changePct.toFixed(1)}%)`;
}

export async function sendAlertDigest(
  to: string,
  userName: string | null,
  items: AlertDigestItem[]
): Promise<void> {
  const greeting = userName ? `Hi ${escapeHtml(userName)},` : "Hi there,";
  const count = items.length;
  const html = emailLayout(`
    <h2 style="color:#fff;font-size:18px;font-weight:600;margin:0 0 16px">Daily Price Alert Digest</h2>
    <p style="margin:0 0 24px;color:#9ca3af">${greeting} The following card${count !== 1 ? "s" : ""} crossed your alert thresholds today.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <thead>
        <tr style="border-bottom:2px solid #374151;color:#6b7280;text-align:left">
          <th style="padding:8px">Card</th>
          <th style="padding:8px">Was</th>
          <th style="padding:8px">Now (NM)</th>
          <th style="padding:8px">Change</th>
        </tr>
      </thead>
      <tbody>${items.map(digestRowHtml).join("")}</tbody>
    </table>
    <p style="margin:24px 0 0;font-size:13px">
      <a href="${SITE_URL}/account/alerts" style="color:${ACCENT}">Manage your alerts</a>
    </p>
  `);
  const text = [
    `${BRAND_NAME}: ${count} price alert${count !== 1 ? "s" : ""} triggered`,
    "",
    userName ? `Hi ${userName},` : "Hi there,",
    "The following cards crossed your alert thresholds today:",
    "",
    ...items.map(digestRowText),
    "",
    `Manage your alerts: ${SITE_URL}/account/alerts`,
    "card-find.ca",
  ].join("\n");
  await sendTransactionalEmail({
    to,
    subject: `${BRAND_NAME}: ${count} price alert${count !== 1 ? "s" : ""} triggered`,
    html,
    text,
  });
}
