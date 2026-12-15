"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { ToggleGroup, ToggleGroupItem } from "@/components/shadcn/toggle-group";

const densityOptions = [
  { value: "few", label: "Few" },
  { value: "regular", label: "Regular" },
  { value: "many", label: "Many" },
  { value: "most", label: "Most" },
] as const;

const groupWrap = "overflow-hidden rounded-lg border border-border-default bg-control";
const itemBase =
  "rounded-none text-gray-400 hover:bg-white/5 hover:text-white data-[state=on]:bg-control-hover data-[state=on]:text-white";

export default function GridControls({
  currentDensity,
  currentView,
}: {
  currentDensity: string;
  currentView: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function setParam(key: string, value: string, defaultValue: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === defaultValue) {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    router.push(`/cards?${params.toString()}`);
  }

  return (
    <div className="flex items-center gap-2">
      {/* View toggle */}
      <ToggleGroup
        type="single"
        value={currentView}
        // Radix single toggles allow deselect (empty value) — ignore that and keep the active view.
        onValueChange={(value) => value && setParam("view", value, "grid")}
        className={groupWrap}
        aria-label="View"
      >
        <ToggleGroupItem value="grid" title="Grid view" className={`${itemBase} px-2.5 py-1.5`}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
          </svg>
        </ToggleGroupItem>
        <ToggleGroupItem value="table" title="Table view" className={`${itemBase} px-2.5 py-1.5`}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </ToggleGroupItem>
      </ToggleGroup>

      {/* Density (only relevant for grid view) */}
      {currentView === "grid" && (
        <>
        {/* The Few/Regular/Many/Most buttons had no label saying what they change. */}
        <span className="hidden text-xs font-bold text-gray-400 sm:inline">Cards per row</span>
        <ToggleGroup
          type="single"
          value={currentDensity}
          onValueChange={(value) => value && setParam("density", value, "regular")}
          className={groupWrap}
          aria-label="Cards per row"
        >
          {densityOptions.map((opt) => (
            <ToggleGroupItem
              key={opt.value}
              value={opt.value}
              className={`${itemBase} px-3 py-1.5 text-xs font-semibold`}
            >
              {opt.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        </>
      )}
    </div>
  );
}
