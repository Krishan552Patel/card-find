"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import BrandMark from "@/components/BrandMark";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/account";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });
    setLoading(false);
    if (result?.error) {
      setError("Invalid email or password.");
    } else {
      router.push(callbackUrl);
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-bg">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center" aria-label="Card Find home">
            <BrandMark size="lg" />
          </Link>
          <h1 className="text-xl font-bold text-white mt-4">Sign in to your account</h1>
          <p className="text-gray-400 text-sm mt-1">
            Don&apos;t have an account?{" "}
            <Link href="/register" className="font-bold text-tint-teal hover:text-tint-teal">Create one</Link>
          </p>
        </div>
        <form onSubmit={handleSubmit} className="bg-panel border border-border-default rounded-lg p-6 space-y-4">
          {error && (
            <div className="bg-red-900/30 border-2 border-red-700/50 text-red-300 text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}
          <div>
            <label className="block text-sm font-bold text-gray-300 mb-1.5">Email</label>
            <input
              type="email" required value={email} onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full bg-inset border border-border-default rounded-lg px-3 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60 text-sm"
            />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-sm font-bold text-gray-300">Password</label>
              <Link href="/forgot-password" className="text-xs font-bold text-tint-teal hover:text-tint-teal">Forgot password?</Link>
            </div>
            <input
              type="password" required value={password} onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-inset border border-border-default rounded-lg px-3 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60 text-sm"
            />
          </div>
          <button
            type="submit" disabled={loading}
            className="w-full bg-primary hover:bg-tint-pink disabled:opacity-60 text-primary-fg font-semibold py-2.5 rounded-lg transition text-sm"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
