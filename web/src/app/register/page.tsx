"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import BrandMark from "@/components/BrandMark";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function set(k: keyof typeof form) { return (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [k]: e.target.value })); }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) { setError("Passwords do not match."); return; }
    if (form.password.length < 8) { setError("Password must be at least 8 characters."); return; }
    setLoading(true);
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.name, email: form.email, password: form.password }),
    });
    const data: { error?: string; verificationEmailSent?: boolean } = await res.json();
    if (!res.ok) { setError(data.error || "Registration failed."); setLoading(false); return; }
    await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    router.push(data.verificationEmailSent === false ? "/account?verificationEmail=failed" : "/account?registered=1");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-bg">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center" aria-label="Card Find home">
            <BrandMark size="lg" />
          </Link>
          <h1 className="text-xl font-bold text-white mt-4">Create your account</h1>
          <p className="text-gray-400 text-sm mt-1">
            Already have an account?{" "}
            <Link href="/login" className="font-bold text-tint-teal hover:text-tint-teal">Sign in</Link>
          </p>
        </div>
        <form onSubmit={handleSubmit} className="bg-panel border border-border-default rounded-lg p-6 space-y-4">
          {error && <div className="bg-red-900/30 border-2 border-red-700/50 text-red-300 text-sm rounded-lg px-4 py-3">{error}</div>}
          {[
            { label: "Name", key: "name", type: "text", placeholder: "Your name" },
            { label: "Email", key: "email", type: "email", placeholder: "you@example.com" },
            { label: "Password", key: "password", type: "password", placeholder: "Min. 8 characters" },
            { label: "Confirm Password", key: "confirm", type: "password", placeholder: "Repeat password" },
          ].map(({ label, key, type, placeholder }) => (
            <div key={key}>
              <label className="block text-sm font-bold text-gray-300 mb-1.5">{label}</label>
              <input
                type={type} required value={form[key as keyof typeof form]}
                onChange={set(key as keyof typeof form)} placeholder={placeholder}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60 text-sm"
              />
            </div>
          ))}
          <button type="submit" disabled={loading}
            className="w-full bg-primary hover:bg-tint-pink disabled:opacity-60 text-primary-fg font-semibold py-2.5 rounded-lg transition text-sm">
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
