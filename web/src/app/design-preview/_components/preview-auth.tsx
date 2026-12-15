"use client";

import { useEffect, useState } from "react";
import { signIn, signOut } from "next-auth/react";
import { cx, Panel } from "./preview-ui";

type Mode = "signin" | "register" | "reset";
type Status = "idle" | "loading" | "ok" | "error";
type Session = { name?: string; email?: string; email_verified?: boolean } | null;

const MODES: Array<{ value: Mode; label: string }> = [
  { value: "signin", label: "Sign In" },
  { value: "register", label: "Register" },
  { value: "reset", label: "Reset" },
];

export function PreviewAuth() {
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [session, setSession] = useState<Session | undefined>(undefined);

  async function loadSession() {
    try {
      const res = await fetch("/api/account/me", { cache: "no-store" });
      setSession(res.ok ? ((await res.json()) as Session) : null);
    } catch {
      setSession(null);
    }
  }

  useEffect(() => {
    loadSession();
  }, []);

  function reset(next: Mode) {
    setMode(next);
    setStatus("idle");
    setMessage("");
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (mode === "signin") {
      setStatus("loading");
      setMessage("");
      const result = await signIn("credentials", { email, password, redirect: false });
      if (result?.error) {
        setStatus("error");
        setMessage("Invalid email or password.");
      } else {
        setStatus("ok");
        setMessage("Signed in — account & admin previews will now load your real data.");
        loadSession();
      }
      return;
    }

    if (mode === "register") {
      if (!window.confirm("This creates a REAL account in your database and sends a real verification email. Continue?")) return;
      setStatus("loading");
      setMessage("");
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setMessage(data.error || "Registration failed.");
      } else {
        setStatus("ok");
        setMessage("Account created. Switch to Sign In to continue.");
      }
      return;
    }

    // reset
    if (!window.confirm("This sends a REAL password-reset email if the account exists. Continue?")) return;
    setStatus("loading");
    setMessage("");
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (res.ok) {
      setStatus("ok");
      setMessage("If that email exists, a reset link was sent.");
    } else {
      setStatus("error");
      setMessage("Could not send reset email.");
    }
  }

  async function handleSignOut() {
    await signOut({ redirect: false });
    setStatus("idle");
    setMessage("Signed out.");
    loadSession();
  }

  const fieldClass =
    "rounded-lg border-2 border-white/10 bg-[#060a12] px-4 py-3 text-sm font-bold text-white outline-none transition focus:border-emerald-400";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Panel>
        <div className="mb-5 flex overflow-hidden rounded-lg border-2 border-white/10 bg-[#101827]">
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => reset(item.value)}
              className={cx(
                "flex-1 px-3 py-2 text-xs font-black uppercase tracking-wider",
                mode === item.value ? "bg-emerald-400 text-[#07110d]" : "text-gray-400 hover:bg-white/5 hover:text-white",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="grid gap-3">
          {mode === "register" && (
            <label className="grid gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.22em] text-gray-500">Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required className={fieldClass} placeholder="Your name" />
            </label>
          )}
          <label className="grid gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-[0.22em] text-gray-500">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={fieldClass} placeholder="you@example.com" />
          </label>
          {mode !== "reset" && (
            <label className="grid gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.22em] text-gray-500">Password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className={fieldClass} placeholder="••••••••" />
            </label>
          )}

          {message && (
            <p className={cx("text-sm font-bold", status === "error" ? "text-red-300" : "text-emerald-300")}>{message}</p>
          )}

          <button
            type="submit"
            disabled={status === "loading"}
            className="mt-2 rounded-lg border-2 border-emerald-400 bg-emerald-400 px-4 py-3 text-xs font-black uppercase tracking-wide text-[#07110d] transition hover:bg-emerald-300 disabled:opacity-60"
          >
            {status === "loading"
              ? "Working…"
              : mode === "signin"
                ? "Sign In"
                : mode === "register"
                  ? "Create Account"
                  : "Send Reset Link"}
          </button>
        </form>
      </Panel>

      <Panel className="self-start">
        <h2 className="text-xs font-black uppercase tracking-[0.22em] text-gray-500">Current Session</h2>
        {session === undefined ? (
          <p className="mt-3 text-sm text-gray-500">Checking…</p>
        ) : session ? (
          <div className="mt-3 space-y-3">
            <div>
              <p className="text-lg font-black text-white">{session.name || "Account"}</p>
              <p className="font-mono text-xs text-gray-500">{session.email}</p>
            </div>
            <span
              className={cx(
                "inline-block rounded-md border-2 px-2 py-1 text-[10px] font-black uppercase tracking-wider",
                session.email_verified ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" : "border-amber-400/40 bg-amber-400/10 text-amber-300",
              )}
            >
              {session.email_verified ? "Verified" : "Email not verified"}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-1 w-full rounded-lg border-2 border-white/10 bg-[#060a12] px-4 py-2.5 text-xs font-black uppercase tracking-wide text-gray-300 transition hover:border-red-400/50 hover:text-white"
            >
              Sign out
            </button>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-6 text-gray-500">
            Not signed in. Sign in to load real account and admin data; account/admin previews otherwise show the real
            signed-out state.
          </p>
        )}
      </Panel>
    </div>
  );
}
