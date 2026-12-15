"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import Link from "next/link";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border-default bg-panel p-6 mb-6">
      <h2 className="text-base font-bold text-white mb-5">{title}</h2>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block mb-4">
      <span className="block text-xs font-bold text-gray-400 mb-1">{label}</span>
      {children}
    </label>
  );
}

type Status = { ok?: boolean; msg: string } | null;

function StatusMsg({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <p className={`mt-2 text-sm ${status.ok ? "text-price-up" : "text-price-down"}`}>
      {status.msg}
    </p>
  );
}

const inputCls = "w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60";
const btnPrimary = "px-4 py-2 rounded-lg bg-primary text-primary-fg text-sm font-semibold hover:bg-tint-pink transition disabled:opacity-50";
const btnDanger  = "px-4 py-2 rounded-lg bg-red-900/60 border-2 border-red-700 text-red-300 text-sm font-bold hover:bg-red-900 transition disabled:opacity-50";

export default function SecurityPage() {
  const router = useRouter();

  // Change password
  const [cpCurrent, setCpCurrent]   = useState("");
  const [cpNew,     setCpNew]       = useState("");
  const [cpConfirm, setCpConfirm]   = useState("");
  const [cpStatus,  setCpStatus]    = useState<{ ok?: boolean; msg: string } | null>(null);
  const [cpLoading, setCpLoading]   = useState(false);

  // Change email
  const [cePassword, setCePassword] = useState("");
  const [ceEmail,    setCeEmail]    = useState("");
  const [ceStatus,   setCeStatus]   = useState<{ ok?: boolean; msg: string } | null>(null);
  const [ceLoading,  setCeLoading]  = useState(false);

  // Delete account
  const [delPassword, setDelPassword] = useState("");
  const [delConfirm,  setDelConfirm]  = useState("");
  const [delStatus,   setDelStatus]   = useState<{ ok?: boolean; msg: string } | null>(null);
  const [delLoading,  setDelLoading]  = useState(false);
  const [showDel,     setShowDel]     = useState(false);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (cpNew !== cpConfirm) { setCpStatus({ msg: "New passwords don't match." }); return; }
    setCpLoading(true); setCpStatus(null);
    const res = await fetch("/api/account/security", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "change_password", currentPassword: cpCurrent, newPassword: cpNew }),
    });
    const data = await res.json();
    if (res.ok) { setCpStatus({ ok: true, msg: "Password updated." }); setCpCurrent(""); setCpNew(""); setCpConfirm(""); }
    else         { setCpStatus({ msg: data.error ?? "Failed." }); }
    setCpLoading(false);
  }

  async function changeEmail(e: React.FormEvent) {
    e.preventDefault();
    setCeLoading(true); setCeStatus(null);
    const res = await fetch("/api/account/security", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "change_email", currentPassword: cePassword, newEmail: ceEmail }),
    });
    const data = await res.json();
    if (res.ok) { setCeStatus({ ok: true, msg: "Email updated. Check your inbox to verify the new address." }); setCePassword(""); setCeEmail(""); }
    else         { setCeStatus({ msg: data.error ?? "Failed." }); }
    setCeLoading(false);
  }

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (delConfirm !== "DELETE") { setDelStatus({ msg: 'Type DELETE to confirm.' }); return; }
    setDelLoading(true); setDelStatus(null);
    const res = await fetch("/api/account/security", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: delPassword }),
    });
    const data = await res.json();
    if (res.ok && data.deleted) {
      await signOut({ redirect: false });
      router.push("/?accountDeleted=1");
    } else {
      setDelStatus({ msg: data.error ?? "Failed." });
      setDelLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-6">
        <Link href="/account" className="text-sm text-gray-400 hover:text-white transition">← Back to account</Link>
        <h1 className="mt-3 text-2xl font-bold text-white">Security</h1>
        <p className="text-sm text-gray-400 mt-1">Manage your password, email, and account data.</p>
      </div>

      {/* Change password */}
      <Section title="Change password">
        <form onSubmit={changePassword} className="space-y-3">
          <Field label="Current password">
            <input type="password" value={cpCurrent} onChange={e => setCpCurrent(e.target.value)} required className={inputCls} autoComplete="current-password" />
          </Field>
          <Field label="New password (min 8 characters)">
            <input type="password" value={cpNew} onChange={e => setCpNew(e.target.value)} required minLength={8} className={inputCls} autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password">
            <input type="password" value={cpConfirm} onChange={e => setCpConfirm(e.target.value)} required className={inputCls} autoComplete="new-password" />
          </Field>
          <button type="submit" disabled={cpLoading} className={btnPrimary}>
            {cpLoading ? "Saving…" : "Update password"}
          </button>
          <StatusMsg status={cpStatus} />
        </form>
      </Section>

      {/* Change email */}
      <Section title="Change email">
        <form onSubmit={changeEmail} className="space-y-3">
          <Field label="Current password">
            <input type="password" value={cePassword} onChange={e => setCePassword(e.target.value)} required className={inputCls} autoComplete="current-password" />
          </Field>
          <Field label="New email address">
            <input type="email" value={ceEmail} onChange={e => setCeEmail(e.target.value)} required className={inputCls} autoComplete="email" />
          </Field>
          <button type="submit" disabled={ceLoading} className={btnPrimary}>
            {ceLoading ? "Saving…" : "Update email"}
          </button>
          <StatusMsg status={ceStatus} />
        </form>
      </Section>

      {/* Delete account */}
      <Section title="Delete account">
        <p className="text-sm text-gray-400 mb-4">
          Permanently delete your account and all data — collection, alerts, watchlist, borrowing history. This cannot be undone.
        </p>
        {!showDel ? (
          <button onClick={() => setShowDel(true)} className={btnDanger}>
            Delete my account
          </button>
        ) : (
          <form onSubmit={deleteAccount} className="space-y-3">
            <Field label="Current password">
              <input type="password" value={delPassword} onChange={e => setDelPassword(e.target.value)} required className={inputCls} autoComplete="current-password" />
            </Field>
            <Field label='Type DELETE to confirm'>
              <input type="text" value={delConfirm} onChange={e => setDelConfirm(e.target.value)} placeholder="DELETE" className={inputCls} />
            </Field>
            <div className="flex gap-3">
              <button type="submit" disabled={delLoading} className={btnDanger}>
                {delLoading ? "Deleting…" : "Permanently delete account"}
              </button>
              <button type="button" onClick={() => setShowDel(false)} className="px-4 py-2 rounded-lg border border-border-default text-gray-400 text-sm font-bold hover:text-white hover:border-white/20 transition">
                Cancel
              </button>
            </div>
            <StatusMsg status={delStatus} />
          </form>
        )}
      </Section>
    </div>
  );
}
