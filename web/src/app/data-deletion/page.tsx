import Link from "next/link";
import type { Metadata } from "next";

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@card-find.ca";

export const metadata: Metadata = {
  title: "Data Deletion",
  description: "How to delete your Card-Find account data.",
};

export default function DataDeletionPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-gray-300">
      <h1 className="text-3xl font-bold text-white">Data Deletion</h1>
      <p className="mt-4 text-sm leading-6">
        You can permanently delete your account and account-owned data from the account security
        page. This removes saved collections, alerts, watchlists, borrowing records, and related
        preferences.
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/account/security"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition hover:bg-tint-pink"
        >
          Open account security
        </Link>
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=Data%20deletion%20request`}
          className="rounded-lg border border-border-default px-4 py-2 text-sm font-bold text-gray-200 transition hover:border-white/20 hover:text-white"
        >
          Email support
        </a>
      </div>

      <div className="mt-8 space-y-4 text-sm leading-6">
        <section>
          <h2 className="text-lg font-bold text-white">Before You Delete</h2>
          <p className="mt-2">
            Deletion is intended to be permanent. Export or copy any information you still need
            before deleting the account.
          </p>
        </section>
        <section>
          <h2 className="text-lg font-bold text-white">Backup And Legal Records</h2>
          <p className="mt-2">
            Some technical records may remain for a limited period in backups, security logs, or
            provider systems when required for service integrity, abuse prevention, or legal
            obligations.
          </p>
        </section>
      </div>
    </div>
  );
}
