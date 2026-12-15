"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  role: string;
  email_verified: boolean;
  created_at: string | null;
  last_seen_at: string | null;
}

const ROLES = ["user", "moderator", "admin", "super_admin"];

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

export default function AdminUsers() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string>("");

  function load() {
    setLoading(true);
    fetch("/api/admin/users")
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((d: AdminUserRow[]) => setUsers(d))
      .catch(() => setErr("Failed to load users"))
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function patch(id: string, body: Record<string, unknown>) {
    setBusy(id);
    setErr("");
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error ?? `Update failed (HTTP ${res.status})`);
        return;
      }
      // Optimistically reflect the change.
      setUsers(prev => prev.map(u => u.id === id ? {
        ...u,
        ...(typeof body.role === "string" ? { role: body.role } : {}),
        ...(typeof body.email_verified === "boolean" ? { email_verified: body.email_verified } : {}),
      } : u));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">Users {users.length > 0 && <span className="text-gray-500 text-base font-normal font-mono">({users.length})</span>}</h1>
        <Link href="/admin" className="text-sm font-bold text-gray-400 hover:text-tint-teal transition">← Dashboard</Link>
      </div>

      {err && <p className="text-sm text-red-300 mb-4">{err}</p>}

      {loading ? (
        <p className="text-gray-500">Loading…</p>
      ) : (
        <div className="overflow-x-auto bg-panel border border-border-default rounded-lg">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left font-mono text-[11px] text-text-muted border-b border-white/10">
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Verified</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className="border-b border-white/5 last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-bold text-white">{u.name || "—"}</div>
                    <div className="text-xs text-gray-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={busy === u.id}
                      onChange={e => patch(u.id, { role: e.target.value })}
                      className="bg-inset border border-border-default rounded-lg px-2 py-1 text-gray-200 text-xs disabled:opacity-50 focus:outline-none focus:border-accent-pink/60"
                    >
                      {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {u.email_verified ? (
                      <span className="text-xs font-bold text-tint-teal">✓ verified</span>
                    ) : (
                      <button
                        onClick={() => patch(u.id, { email_verified: true })}
                        disabled={busy === u.id}
                        className="text-xs px-2 py-1 rounded-lg bg-control border border-border-default text-gray-300 hover:text-white hover:border-white/20 disabled:opacity-50 transition"
                      >
                        Mark verified
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-400 font-mono">{fmtDate(u.created_at)}</td>
                  <td className="px-4 py-3 text-gray-400 font-mono">{fmtDate(u.last_seen_at)}</td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-500">No users found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
