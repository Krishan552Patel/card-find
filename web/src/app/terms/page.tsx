import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: "Terms for using Card-Find.",
};

const UPDATED_AT = "June 14, 2026";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-gray-300">
      <p className="text-sm text-gray-500">Last updated {UPDATED_AT}</p>
      <h1 className="mt-2 text-3xl font-bold text-white">Terms of Use</h1>

      <div className="mt-8 space-y-8 text-sm leading-6">
        <section>
          <h2 className="text-lg font-bold text-white">Use Of The Service</h2>
          <p className="mt-2">
            Card-Find helps users compare trading card listings, save account data, and receive
            optional price-alert notifications. You are responsible for keeping your account
            credentials secure and for activity that happens through your account.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Prices And Availability</h2>
          <p className="mt-2">
            Prices, stock status, and card data are provided for convenience and can change or be
            incorrect. Always confirm final pricing, condition, shipping, tax, and availability
            with the retailer before purchasing.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Acceptable Use</h2>
          <p className="mt-2">
            Do not abuse, scrape, overload, reverse engineer, or interfere with the service, and
            do not use it for unlawful activity. We may limit, suspend, or remove access when
            needed to protect the service or other users.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Third-Party Content</h2>
          <p className="mt-2">
            Card images, card metadata, retailer listings, and external links may come from third
            parties. Their content, stores, pricing, availability, and policies are not controlled
            by Card-Find.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-white">Changes</h2>
          <p className="mt-2">
            We may update these terms as the product changes. Continuing to use the service after
            updates means you accept the revised terms.
          </p>
        </section>
      </div>
    </div>
  );
}
