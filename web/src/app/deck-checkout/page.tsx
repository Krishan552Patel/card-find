import type { Metadata } from "next";
import { redirect } from "next/navigation";


export const metadata: Metadata = {
  title: "Deck checkout",
  description: "Price a whole deck list across Canadian stores.",
};

export default function DeckCheckoutPage() {
  redirect("/account/decks");
}
