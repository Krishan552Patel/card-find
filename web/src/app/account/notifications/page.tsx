"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Prefs {
  email_alerts: boolean;
  email_digest: "off" | "daily";
  in_app_only: boolean;
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${on ? "bg-accent-teal" : "bg-control border border-border-default"}`}
      aria-pressed={on}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${on ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

function Row({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 border-b border-white/10 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-bold text-white">{title}</p>
        <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function NotificationsPage() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/account/notifications").then(r => r.ok ? r.json() : null).then((d: Prefs | null) => {
      if (d) setPrefs(d);
    });
  }, []);

  async function update(patch: Partial<Prefs>) {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaving(true);
    setSaved(false);
    await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-6">
        <Link href="/account" className="text-sm text-gray-400 hover:text-white transition">← Back to account</Link>
        <h1 className="mt-3 text-2xl font-bold text-white">Notifications</h1>
        <p className="text-sm text-gray-400 mt-1">
          Control how you hear about price alerts.
          {saving && <span className="ml-2 text-gray-500">Saving…</span>}
          {saved && <span className="ml-2 text-tint-teal">Saved ✓</span>}
        </p>
      </div>

      {!prefs ? (
        <div className="h-40 bg-panel border border-border-default rounded-lg animate-pulse" />
      ) : (
        <div className="rounded-lg border border-border-default bg-panel px-5 py-2">
          <Row title="Price alert emails" desc="Email me when one of my price alerts fires.">
            <Toggle on={prefs.email_alerts} onChange={(v) => update({ email_alerts: v })} />
          </Row>

          <Row title="Email digest frequency" desc="Choose whether alert emails are sent by the daily processor.">
            <select
              value={prefs.email_digest}
              onChange={(e) => update({ email_digest: e.target.value as Prefs["email_digest"] })}
              className="bg-inset border border-border-default rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent-pink/60"
            >
              <option value="off">Off</option>
              <option value="daily">Daily</option>
            </select>
          </Row>

          <Row title="In-app only" desc="Mute all emails — show notifications only inside the site.">
            <Toggle on={prefs.in_app_only} onChange={(v) => update({ in_app_only: v })} />
          </Row>
        </div>
      )}
    </div>
  );
}
