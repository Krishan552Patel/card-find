"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/**
 * Admin: download a CardTrader upload sheet for a whole set.
 *
 * The JSON preview runs before the download so skipped rows are visible BEFORE
 * the file leaves — a sheet that is quietly 16 rows short is the failure mode
 * worth catching here, since the gap otherwise shows up as missing inventory
 * only after the upload has already gone through.
 */

interface SetOption {
  value: string;
  label: string;
  count: number;
}

interface Preview {
  set: string;
  setName: string | null;
  columnNames: string;
  rowCount: number;
  totalInSet: number;
  skipped: { name: string; reason: string }[];
}

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"];

const LAYOUTS = [
  {
    value: "review",
    label: "Readable",
    hint: "Adds name, collector number and rarity so you can count against the sheet. CardTrader skips those columns.",
  },
  {
    value: "import",
    label: "Minimal",
    hint: "Just tcgplayer_id, quantity and condition.",
  },
];

export default function SetExportPage() {
  const [sets, setSets] = useState<SetOption[]>([]);
  const [set, setSet] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [condition, setCondition] = useState("NM");
  const [layout, setLayout] = useState("review");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/riftbound/cards?pageSize=1")
      .then((r) => r.json())
      .then((d) => {
        const options: SetOption[] = d?.options?.sets ?? [];
        setSets(options);
        if (options.length) setSet(options[0].value);
      })
      .catch(() => setError("Could not load the set list"));
  }, []);

  const params = useCallback(
    (format: "json" | "csv") =>
      new URLSearchParams({ game: "riftbound", set, quantity, condition, layout, format }).toString(),
    [set, quantity, condition, layout],
  );

  async function loadPreview() {
    if (!set) return;
    setLoading(true);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch(`/api/admin/set-export/cardtrader?${params("json")}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Export failed");
      setPreview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">
          CardTrader Set Export
        </h1>
        <Link
          href="/admin"
          className="text-sm font-bold text-gray-400 transition hover:text-tint-teal"
        >
          &larr; Admin
        </Link>
      </div>

      <p className="mb-6 text-sm text-gray-400">
        Builds a CardTrader bulk-import CSV for every card in a Riftbound set. Preview first to see
        which cards cannot be listed, then download.
      </p>

      <div className="mb-6 grid gap-4 rounded-lg border border-border-default bg-panel p-5 sm:grid-cols-3">
        <label className="text-xs font-semibold text-gray-400">
          Set
          <select
            value={set}
            onChange={(e) => {
              setSet(e.target.value);
              setPreview(null);
            }}
            className="mt-2 w-full rounded border border-border-default bg-inset px-3 py-2 text-sm font-bold text-white"
          >
            {sets.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label} ({s.count})
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-semibold text-gray-400">
          Quantity per card
          <input
            type="number"
            min={0}
            max={999}
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              setPreview(null);
            }}
            className="mt-2 w-full rounded border border-border-default bg-inset px-3 py-2 text-sm font-bold text-white"
          />
          <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-gray-500">
            0 = blank sheet to fill in
          </span>
        </label>

        <label className="text-xs font-semibold text-gray-400">
          Condition
          <select
            value={condition}
            onChange={(e) => {
              setCondition(e.target.value);
              setPreview(null);
            }}
            className="mt-2 w-full rounded border border-border-default bg-inset px-3 py-2 text-sm font-bold text-white"
          >
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mb-6 rounded-lg border border-border-default bg-panel p-5">
        <div className="mb-3 text-xs font-semibold text-gray-400">
          Sheet format
        </div>
        <div className="flex flex-wrap gap-2">
          {LAYOUTS.map((l) => (
            <button
              key={l.value}
              onClick={() => {
                setLayout(l.value);
                setPreview(null);
              }}
              className={`rounded border-2 px-3 py-2 text-xs font-semibold transition ${
                layout === l.value
                  ? "border-accent-teal/40 bg-accent-teal/20 text-tint-teal"
                  : "border-white/10 bg-inset text-gray-400 hover:text-white"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500">
          {LAYOUTS.find((l) => l.value === layout)?.hint}
        </p>
      </div>

      <div className="mb-6 flex flex-wrap gap-3">
        <button
          onClick={loadPreview}
          disabled={!set || loading}
          className="rounded border-2 border-accent-teal/40 bg-accent-teal/20 px-4 py-2 text-sm font-semibold text-tint-teal transition hover:bg-accent-teal/30 disabled:opacity-40"
        >
          {loading ? "Checking..." : "Preview"}
        </button>
        <a
          href={`/api/admin/set-export/cardtrader?${params("csv")}`}
          className={`rounded border-2 px-4 py-2 text-sm font-semibold transition ${
            preview
              ? "border-white/20 bg-white/10 text-white hover:bg-white/20"
              : "pointer-events-none border-white/10 bg-white/5 text-text-muted"
          }`}
        >
          Download CSV
        </a>
      </div>

      {error && (
        <div className="rounded border-2 border-red-500/40 bg-red-500/10 p-4 text-sm font-bold text-red-300">
          {error}
        </div>
      )}

      {preview && (
        <div className="rounded-lg border border-border-default bg-panel p-5">
          <div className="mb-4 grid grid-cols-3 gap-4">
            <Stat label="In set" value={preview.totalInSet} />
            <Stat label="Exportable" value={preview.rowCount} />
            <Stat label="Skipped" value={preview.skipped.length} />
          </div>

          <div className="mb-4 text-xs text-gray-400">
            Paste this as CardTrader&apos;s <code className="text-gray-200">column_names</code>:{" "}
            <code className="rounded bg-inset px-2 py-1 font-mono text-tint-teal">
              {preview.columnNames}
            </code>
          </div>

          {preview.skipped.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-bold text-amber-300">
                {preview.skipped.length} card{preview.skipped.length === 1 ? "" : "s"} cannot be
                listed
              </summary>
              <ul className="mt-3 space-y-1 text-xs text-gray-400">
                {preview.skipped.map((s, i) => (
                  <li key={`${s.name}-${i}`}>
                    <span className="text-gray-200">{s.name}</span> &mdash; {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border-default bg-inset p-3">
      <div className="font-mono text-2xl font-black text-white">{value}</div>
      <div className="text-[11px] font-semibold text-gray-500">{label}</div>
    </div>
  );
}
