import type { Metadata } from "next";

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@card-find.ca";

export const metadata: Metadata = {
  title: "Contact Support",
  description: "Contact Card-Find support.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-gray-300">
      <h1 className="text-3xl font-bold text-white">Contact Support</h1>
      <p className="mt-4 text-sm leading-6">
        For account help, price-alert issues, retailer data corrections, or security concerns,
        email support and include the email address on your account plus any relevant card,
        alert, or retailer details.
      </p>

      <div className="mt-8 rounded-lg border border-border-default bg-panel p-5">
        <p className="font-mono text-[11px] text-text-muted">Support email</p>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="mt-2 inline-block text-lg font-bold text-tint-teal hover:text-tint-teal"
        >
          {SUPPORT_EMAIL}
        </a>
      </div>

      <div className="mt-8 space-y-4 text-sm leading-6">
        <section>
          <h2 className="text-lg font-bold text-white">Account And Billing</h2>
          <p className="mt-2">
            Include the account email and a short description of what changed or stopped working.
            Do not send passwords or verification tokens.
          </p>
        </section>
        <section>
          <h2 className="text-lg font-bold text-white">Price Or Card Data</h2>
          <p className="mt-2">
            Include the card name, game, retailer, and the listing URL when available. Price and
            stock data can move quickly, so screenshots are helpful for mismatches.
          </p>
        </section>
      </div>
    </div>
  );
}
