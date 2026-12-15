"use client";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import BrandMark from "@/components/BrandMark";

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) { setError("Passwords do not match."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    setLoading(true);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    setLoading(false);
    if (res.ok) { setDone(true); setTimeout(() => router.push("/login"), 2000); }
    else { const d = await res.json(); setError(d.error || "Reset failed."); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-bg">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center" aria-label="Card Find home">
            <BrandMark size="lg" />
          </Link>
          <h1 className="text-xl font-bold text-white mt-4">Set new password</h1>
        </div>
        <div className="bg-panel border border-border-default rounded-lg p-6">
          {done ? (
            <div className="text-center space-y-3">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-accent-teal/15 mb-2">
                <svg className="w-6 h-6 text-tint-teal" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-white font-bold">Password updated!</p>
              <p className="text-gray-400 text-sm">Redirecting you to sign in…</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <div className="bg-red-900/30 border-2 border-red-700/50 text-red-300 text-sm rounded-lg px-4 py-3">{error}</div>}
              <div>
                <label className="block text-sm font-bold text-gray-300 mb-1.5">New Password</label>
                <input type="password" required value={password} onChange={e => setPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  className="w-full bg-inset border border-border-default rounded-lg px-3 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-300 mb-1.5">Confirm Password</label>
                <input type="password" required value={confirm} onChange={e => setConfirm(e.target.value)}
                  placeholder="Repeat new password"
                  className="w-full bg-inset border border-border-default rounded-lg px-3 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60 text-sm" />
              </div>
              <button type="submit" disabled={loading}
                className="w-full bg-primary hover:bg-tint-pink disabled:opacity-60 text-primary-fg font-semibold py-2.5 rounded-lg transition text-sm">
                {loading ? "Updating…" : "Update password"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
