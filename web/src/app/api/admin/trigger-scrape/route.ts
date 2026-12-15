import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireRole } from "@/lib/require-role";
import { insertAdminLog } from "@/lib/auth-queries";

const WORKFLOWS: Record<string, string> = {
  fab:       "scrape-prices.yml",
  magic:     "scrape-magic-prices.yml",
  pokemon:   "scrape-pokemon-prices.yml",
  riftbound: "scrape-riftbound-prices.yml",
};

/**
 * POST /api/admin/trigger-scrape  { game }
 * Dispatches the game's scraper GitHub Actions workflow.
 * Requires GITHUB_ADMIN_TOKEN (workflow scope) + GITHUB_REPO ("owner/repo").
 */
export async function POST(req: NextRequest) {
  const guard = await requireRole("admin");
  if (guard) return guard;

  const session = await auth();
  const { game } = await req.json();
  const workflow = WORKFLOWS[game];
  if (!workflow) return NextResponse.json({ error: "invalid game" }, { status: 400 });

  const token = process.env.GITHUB_ADMIN_TOKEN?.trim();
  const repo  = process.env.GITHUB_REPO?.trim(); // e.g. "owner/repo"
  if (!token || !repo) {
    return NextResponse.json(
      { error: "Scraper triggering not configured (set GITHUB_ADMIN_TOKEN and GITHUB_REPO)." },
      { status: 503 },
    );
  }

  const ref = process.env.GITHUB_REF_NAME?.trim() || "main";
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ ref }),
  });

  if (!res.ok && res.status !== 204) {
    const detail = await res.text().catch(() => "");
    console.error("[admin/trigger-scrape] GitHub dispatch failed:", res.status, detail);
    return NextResponse.json({ error: `GitHub dispatch failed (HTTP ${res.status})` }, { status: 502 });
  }

  await insertAdminLog(session!.user!.id, "trigger_scrape", game, workflow);
  return NextResponse.json({ ok: true, workflow });
}
