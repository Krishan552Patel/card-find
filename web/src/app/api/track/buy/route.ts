import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { recordBuyClick } from "@/lib/auth-queries";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// Outbound "buy" click beacon (sent via navigator.sendBeacon as the tab
// navigates to the store). Anonymous clicks are recorded with user_id = null.
// This is a public write endpoint, so it is IP rate-limited and only accepts
// http(s) URLs.
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!(await checkRateLimit(`track:buy:ip:${ip}`, 120, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await req.json().catch(() => null) as { href?: string; page?: string } | null;
  let url: URL;
  try {
    url = new URL(body?.href ?? "");
  } catch {
    return NextResponse.json({ error: "Bad href" }, { status: 400 });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return NextResponse.json({ error: "Bad href" }, { status: 400 });
  }

  const session = await auth();
  await recordBuyClick({
    userId: session?.user?.id ?? null,
    store: url.hostname.replace(/^www\./, ""),
    href: url.href,
    page: typeof body?.page === "string" ? body.page : null,
  });
  return NextResponse.json({ ok: true });
}
