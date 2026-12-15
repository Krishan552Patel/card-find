// One-line key for the price table's short codes. Desktop gets hover
// tooltips on each badge; touch screens have no hover, so phones show this.
const CONDITIONS = "NM Near Mint · LP Lightly Played · MP Moderately Played · HP Heavily Played · DMG Damaged";
const FAB_FOILINGS = "NF Non-foil · RF Rainbow Foil · CF Cold Foil · GF Gold Cold Foil";

export default function PriceLegend({ fabFoiling = false }: { fabFoiling?: boolean }) {
  return (
    <p className="mb-3 text-[11px] leading-5 text-gray-400 sm:hidden">
      {CONDITIONS}
      {fabFoiling ? ` · ${FAB_FOILINGS}` : ""}
    </p>
  );
}
