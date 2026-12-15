import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Card-Find handles account, alert, and site usage data.",
};

const UPDATED_AT = "June 14, 2026";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-gray-300">
      <p className="text-sm text-gray-500">Last updated {UPDATED_AT}</p>
      <h1 className="mt-2 text-3xl font-bold text-white">Privacy Policy</h1>

      <div className="mt-8 space-y-8 text-sm leading-6">
        <section>
          <h2 className="text-lg font-bold text-white">Information We Collect</h2>
          <p className="mt-2">
            Card-Find collects the information needed to run accounts, saved collections,
            watchlists, price alerts, borrowing tools, and account security. This can include
            your name, email address, password hash, saved card data, alert settings, and
            notification preferences.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">How We Use Information</h2>
          <p className="mt-2">
            We use account data to sign you in, secure your account, send verification and
            password reset emails, deliver enabled price-alert emails, maintain your saved
            cards, and diagnose service issues.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Analytics And Logs</h2>
          <p className="mt-2">
            We may use privacy-conscious analytics and server logs to understand site health,
            performance, errors, and abuse patterns. Logs can include technical information such
            as request time, route, browser details, and IP-derived rate-limit signals.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Data Sharing</h2>
          <p className="mt-2">
            We do not sell personal information. We use service providers for hosting, email
            delivery, analytics, error monitoring, and database storage. These providers process
            data only as needed to operate the service.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Your Choices</h2>
          <p className="mt-2">
            You can update notification settings from your account, unsubscribe by turning off
            alert emails, and delete your account from account security. Account deletion removes
            account-owned data such as collections, alerts, watchlists, and borrowing records.
          </p>
        </section>
      </div>
    </div>
  );
}
