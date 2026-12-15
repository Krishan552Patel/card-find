"use client";

// Flesh and Blood filter panel: class, talent, subtype, keywords, set, rarity,
// pitch, foiling, in-stock only, and numeric stats such as cost and power.
//
// Filter options come from /api/cards/filters. Selections are written to the
// URL search params, which the server-rendered card list reads, so filtered
// views are shareable. Long option lists get a searchable picker; the rarely
// used filters sit in the "advanced" modal.

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { FilterOptions } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shadcn/command";

// ── Filter keys ──
const FILTER_KEYS = [
    "set", "rarity", "foiling", "edition", "color",
    "class", "pitch", "keyword", "subtype", "talent", "fusion", "specialization", "artVariation", "inStockOnly",
    "power", "health", "cost", "defense",
] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

const ADVANCED_KEYS: FilterKey[] = ["set", "edition", "keyword", "subtype", "talent", "fusion", "specialization", "artVariation", "power", "health", "cost", "defense"];


function cx(...classes: (string | false | undefined)[]) {
    return classes.filter(Boolean).join(" ");
}

const TALENT_VALUES = new Set([
    "Chaos", "Draconic", "Elemental",
    "Light", "Mystic", "Revered", "Reviled", "Royal", "Shadow",
]);

// Fusion elements — displayed in their own filter group
const FUSION_ELEMENTS = ["Earth", "Ice", "Lightning"];

// ────────────────────────────────────────────────────────────────
// Main component
// ────────────────────────────────────────────────────────────────
export default function CardFilters({
    basePath = "/cards",
    collectionAvailable,
}: {
    /**
     * The URL path to push filter params to.
     * Default: "/cards" (browse mode).
     * Pass "/account/collection" when used on the collection page.
     */
    basePath?: string;
    /**
     * When provided, the component enters "collection mode":
     * - Options whose value is NOT in the provided Set are grayed out
     * - Irrelevant filters (pitch, class, stats, in-stock, etc.) are hidden
     * - No availability API calls are made — the Sets act as the availability source
     */
    collectionAvailable?: Partial<Record<FilterKey, Set<string>>>;
}) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [options, setOptions] = useState<FilterOptions | null>(null);
    const [loading, setLoading] = useState(false);
    const [advancedOpen, setAdvancedOpen] = useState(false);

    const collectionMode = !!collectionAvailable; // used only for modal title label

    // Fetch filter options on mount
    useEffect(() => {
        setLoading(true);
        fetch("/api/cards/filters")
            .then((r) => r.json())
            .then((data) => setOptions(data))
            .catch(() => { })
            .finally(() => setLoading(false));
    }, []);

    // Active filter counts
    const activeCount = useMemo(() => {
        let n = 0;
        for (const key of FILTER_KEYS) {
            if (searchParams.get(key)) n++;
        }
        return n;
    }, [searchParams]);

    const advancedKeys = ADVANCED_KEYS;

    const advancedCount = useMemo(() => {
        let n = 0;
        for (const key of advancedKeys) {
            if (searchParams.get(key)) n++;
        }
        return n;
    }, [searchParams, advancedKeys]);

    // ── URL helpers ──
    const setFilter = useCallback((key: FilterKey, value: string | null) => {
        const p = new URLSearchParams(searchParams.toString());
        if (!value) {
            p.delete(key);
        } else {
            p.set(key, value);
        }
        p.delete("page");
        router.push(`${basePath}?${p.toString()}`);
    }, [router, searchParams, basePath]);

    const clearAll = useCallback(() => {
        const p = new URLSearchParams(searchParams.toString());
        for (const key of FILTER_KEYS) p.delete(key);
        p.delete("page");
        router.push(`${basePath}?${p.toString()}`);
    }, [router, searchParams, basePath]);

    const clearAdvanced = useCallback(() => {
        const p = new URLSearchParams(searchParams.toString());
        for (const key of advancedKeys) p.delete(key);
        p.delete("page");
        router.push(`${basePath}?${p.toString()}`);
    }, [router, searchParams, basePath, advancedKeys]);

    const toggleFilter = useCallback((key: FilterKey, value: string) => {
        const current = searchParams.get(key);
        setFilter(key, current === value ? null : value);
    }, [searchParams, setFilter]);

    // Multi-select toggle: adds/removes values from comma-separated URL param
    const toggleMultiFilter = useCallback((key: FilterKey, value: string) => {
        const current = searchParams.get(key) || "";
        const values = current ? current.split(",").filter(Boolean) : [];
        const idx = values.indexOf(value);
        if (idx >= 0) {
            values.splice(idx, 1);
        } else {
            values.push(value);
        }
        setFilter(key, values.length > 0 ? values.join(",") : null);
    }, [searchParams, setFilter]);

    const current = useCallback((key: FilterKey) => searchParams.get(key) || "", [searchParams]);

    if (loading || !options) {
        return (
            <div className="w-full space-y-3">
                <div className="h-10 w-48 animate-pulse rounded-lg bg-white/10" />
            </div>
        );
    }

    return (
        <div className="w-full space-y-4">
            {/* ── In Stock Only toggle ── */}
            <div>
                <button
                    onClick={() => toggleFilter("inStockOnly", "1")}
                    className={cx(
                        "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold border-2 transition-all duration-150",
                        current("inStockOnly") === "1"
                            ? "bg-accent-teal/15 border-accent-teal/50 text-tint-teal"
                            : "bg-control border-white/10 text-gray-400 hover:border-white/30"
                    )}
                >
                    <span className={cx(
                        "w-3 h-3 rounded-full border-2 transition-colors",
                        current("inStockOnly") === "1"
                            ? "bg-accent-teal border-tint-teal"
                            : "border-gray-600"
                    )} />
                    In Stock Only
                </button>
            </div>

            {/* ── Base Filters ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* Pitch */}
                <PillGroup
                    label="Pitch"
                    items={[
                        { value: "0", label: "No pitch" },
                        ...options.pitches.filter(p => p !== "").map((p) => ({ value: p, label: pitchLabel(p) })),
                    ]}
                    filterKey="pitch"
                    current={current("pitch")}
                    onToggle={toggleFilter}
                />

                {/* Class */}
                <SearchableSelect
                    label="Class"
                    items={options.classes.map((c) => ({ value: c, label: c }))}
                    filterKey="class"
                    current={current("class")}
                    onSelect={setFilter}
                />

                {/* Foiling */}
                <PillGroup
                    label="Foiling"
                    items={options.foilings.map((f) => ({ value: f.unique_id, label: f.name }))}
                    filterKey="foiling"
                    current={current("foiling")}
                    onToggle={toggleFilter}
                    collectionOverride={collectionAvailable?.foiling}
                />

                {/* Rarity — both modes */}
                <PillGroup
                    label="Rarity"
                    items={options.rarities.map((r) => ({ value: r.unique_id, label: r.name }))}
                    filterKey="rarity"
                    current={current("rarity")}
                    onToggle={toggleFilter}
                    collectionOverride={collectionAvailable?.rarity}
                />
            </div>

            {/* ── Controls row: More Filters + active pills + Clear ── */}
            <div className="flex flex-wrap items-center gap-2">
                <button
                    onClick={() => setAdvancedOpen(true)}
                    className={cx(
                        "flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border-2 transition-all duration-200",
                        advancedCount > 0
                            ? "bg-accent-teal/15 border-accent-teal/50 text-tint-teal"
                            : "bg-control border-white/10 text-gray-400 hover:border-white/30 hover:text-white"
                    )}
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                    </svg>
                    More Filters
                    {advancedCount > 0 && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent-teal text-[10px] font-black text-primary-fg">
                            {advancedCount}
                        </span>
                    )}
                </button>

                {/* Show active advanced filter pills inline */}
                {advancedKeys.map((key) => {
                    const val = searchParams.get(key);
                    if (!val) return null;
                    // Multi-value keys show individual pills per value
                    if (key === "subtype" || key === "keyword") {
                        return val.split(",").filter(Boolean).map((v) => (
                            <span
                                key={`${key}-${v}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-control border border-border-default text-gray-300"
                            >
                                {formatLabel(key)}: {v}
                                <button
                                    onClick={() => toggleMultiFilter(key, v)}
                                    className="ml-0.5 text-gray-500 hover:text-white transition-colors"
                                >
                                    ×
                                </button>
                            </span>
                        ));
                    }
                    const display = key === "inStockOnly" ? "In Stock" : `${formatLabel(key)}: ${getDisplayValue(key, val, options)}`;
                    return (
                        <span
                            key={key}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-control border border-border-default text-gray-300"
                        >
                            {display}
                            <button
                                onClick={() => setFilter(key, null)}
                                className="ml-0.5 text-gray-500 hover:text-white transition-colors"
                            >
                                ×
                            </button>
                        </span>
                    );
                })}

                {activeCount > 0 && (
                    <button
                        onClick={clearAll}
                        className="ml-auto text-xs font-medium text-gray-400 transition-colors hover:text-white"
                    >
                        Clear all
                    </button>
                )}
            </div>

            {/* ── Advanced Filters Modal ── */}
            {advancedOpen && (
                <AdvancedModal
                    options={options}
                    current={current}
                    toggleFilter={toggleFilter}
                    toggleMultiFilter={toggleMultiFilter}
                    setFilter={setFilter}
                    clearAdvanced={clearAdvanced}
                    advancedCount={advancedCount}
                    onClose={() => setAdvancedOpen(false)}
                    collectionMode={collectionMode}
                    collectionAvailable={collectionAvailable}
                />
            )}
        </div>
    );
}

// ────────────────────────────────────────────────────────────────
// Advanced Filters Modal
// ────────────────────────────────────────────────────────────────
function AdvancedModal({
    options, current, toggleFilter, toggleMultiFilter, setFilter, clearAdvanced, advancedCount, onClose,
    collectionMode, collectionAvailable,
}: {
    options: FilterOptions;
    current: (key: FilterKey) => string;
    toggleFilter: (key: FilterKey, value: string) => void;
    toggleMultiFilter: (key: FilterKey, value: string) => void;
    setFilter: (key: FilterKey, value: string | null) => void;
    clearAdvanced: () => void;
    advancedCount: number;
    onClose: () => void;
    collectionMode: boolean;
    collectionAvailable?: Partial<Record<FilterKey, Set<string>>>;
}) {
    return (
        <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
            <DialogContent className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-lg border border-border-default bg-panel p-0 sm:max-w-2xl">
                <DialogHeader className="border-b border-border-default px-6 py-4 text-left">
                    <DialogTitle className="text-lg font-semibold text-white">
                        {collectionMode ? "More Filters" : "Advanced Filters"}
                    </DialogTitle>
                </DialogHeader>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    {/* Set */}
                    <SearchableSelect
                        label="Set"
                        items={options.sets.map((s) => ({ value: s.set_code, label: s.name }))}
                        filterKey="set"
                        current={current("set")}
                        currentLabel={options.sets.find((s) => s.set_code === current("set"))?.name}
                        onSelect={setFilter}
                        availabilityUrl={collectionMode ? undefined : "/api/cards/sets"}
                        crossFilters={collectionMode ? undefined : {
                            keywords: current("keyword") || undefined,
                            subtypes: current("subtype") || undefined,
                            talent: current("talent") || undefined,
                            fusion: current("fusion") || undefined,
                            specialization: current("specialization") || undefined,
                            class: current("class") || undefined,
                            artVariation: current("artVariation") || undefined,
                            edition: current("edition") || undefined,
                        }}
                        collectionOverride={collectionAvailable?.set}
                    />

                    {/* Edition */}
                    <PillGroup
                        label="Edition"
                        items={options.editions.map((e) => ({ value: e.unique_id, label: e.name }))}
                        filterKey="edition"
                        current={current("edition")}
                        onToggle={toggleFilter}
                        availabilityUrl={collectionMode ? undefined : "/api/cards/editions"}
                        crossFilters={collectionMode ? undefined : {
                            keywords: current("keyword") || undefined,
                            subtypes: current("subtype") || undefined,
                            talent: current("talent") || undefined,
                            fusion: current("fusion") || undefined,
                            specialization: current("specialization") || undefined,
                            class: current("class") || undefined,
                            artVariation: current("artVariation") || undefined,
                            set: current("set") || undefined,
                        }}
                        collectionOverride={collectionAvailable?.edition}
                    />

                    {/* Keyword — scrollable pill buttons with search */}
                    <SearchablePillGroup
                        label="Keyword"
                        items={options.keywords.map((k) => ({ value: k, label: k }))}
                        filterKey="keyword"
                        current={current("keyword")}
                        onToggle={toggleMultiFilter}
                        multiSelect
                        availabilityUrl="/api/cards/keywords"
                        crossFilters={{
                            subtypes: current("subtype") || undefined,
                            talent: current("talent") || undefined,
                            fusion: current("fusion") || undefined,
                            specialization: current("specialization") || undefined,
                            class: current("class") || undefined,
                            artVariation: current("artVariation") || undefined,
                            set: current("set") || undefined,
                            edition: current("edition") || undefined,
                        }}
                    />

                    {/* Subtype — scrollable pill buttons with search */}
                    <SearchablePillGroup
                        label="Subtype"
                        items={options.subtypes
                            .filter((s) => !TALENT_VALUES.has(s) && !FUSION_ELEMENTS.includes(s))
                            .map((s) => ({ value: s, label: s }))}
                        filterKey="subtype"
                        current={current("subtype")}
                        onToggle={toggleMultiFilter}
                        multiSelect
                        availabilityUrl="/api/cards/subtypes"
                        crossFilters={{
                            keywords: current("keyword") || undefined,
                            talent: current("talent") || undefined,
                            fusion: current("fusion") || undefined,
                            specialization: current("specialization") || undefined,
                            class: current("class") || undefined,
                            artVariation: current("artVariation") || undefined,
                            set: current("set") || undefined,
                            edition: current("edition") || undefined,
                        }}
                    />

                    {/* Fusion + Talent */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <PillGroup
                            label="Fusion"
                            items={FUSION_ELEMENTS.map((e) => ({ value: e, label: e }))}
                            filterKey="fusion"
                            current={current("fusion")}
                            onToggle={toggleMultiFilter}
                            multiSelect
                            availabilityUrl="/api/cards/fusions"
                            crossFilters={{
                                keywords: current("keyword") || undefined,
                                subtypes: current("subtype") || undefined,
                                talent: current("talent") || undefined,
                                specialization: current("specialization") || undefined,
                                class: current("class") || undefined,
                                artVariation: current("artVariation") || undefined,
                                set: current("set") || undefined,
                                edition: current("edition") || undefined,
                            }}
                        />
                        <PillGroup
                            label="Talent"
                            items={Array.from(TALENT_VALUES).sort().map((t) => ({ value: t, label: t }))}
                            filterKey="talent"
                            current={current("talent")}
                            onToggle={toggleFilter}
                            availabilityUrl="/api/cards/talents"
                            crossFilters={{
                                keywords: current("keyword") || undefined,
                                subtypes: current("subtype") || undefined,
                                fusion: current("fusion") || undefined,
                                specialization: current("specialization") || undefined,
                                class: current("class") || undefined,
                                artVariation: current("artVariation") || undefined,
                                set: current("set") || undefined,
                                edition: current("edition") || undefined,
                            }}
                        />
                    </div>

                    {/* Specialization + Art Variation */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <SearchableSelect
                            label="Specialization"
                            items={(options.heroes || []).map((h) => ({ value: h, label: h }))}
                            filterKey="specialization"
                            current={current("specialization")}
                            currentLabel={current("specialization") || undefined}
                            onSelect={setFilter}
                            placeholder="None"
                            availabilityUrl="/api/cards/specializations"
                            crossFilters={{
                                keywords: current("keyword") || undefined,
                                subtypes: current("subtype") || undefined,
                                talent: current("talent") || undefined,
                                fusion: current("fusion") || undefined,
                                class: current("class") || undefined,
                                artVariation: current("artVariation") || undefined,
                                set: current("set") || undefined,
                                edition: current("edition") || undefined,
                            }}
                        />
                        <PillGroup
                            label="Art Variation"
                            items={[
                                { value: "AB", label: "Alt Border" },
                                { value: "AA", label: "Alt Art" },
                                { value: "AT", label: "Alt Text" },
                                { value: "EA", label: "Extended Art" },
                                { value: "FA", label: "Full Art" },
                                { value: "HS", label: "Half Size" },
                            ]}
                            filterKey="artVariation"
                            current={current("artVariation")}
                            onToggle={toggleFilter}
                            availabilityUrl="/api/cards/art-variations"
                            crossFilters={{
                                keywords: current("keyword") || undefined,
                                subtypes: current("subtype") || undefined,
                                talent: current("talent") || undefined,
                                fusion: current("fusion") || undefined,
                                specialization: current("specialization") || undefined,
                                class: current("class") || undefined,
                                set: current("set") || undefined,
                                edition: current("edition") || undefined,
                            }}
                        />
                    </div>

                    {/* Stat Filters: Cost, Power, Defense, Health */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <StatInput label="Cost" filterKey="cost" current={current("cost")} onSet={setFilter} />
                        <StatInput label="Power" filterKey="power" current={current("power")} onSet={setFilter} />
                        <StatInput label="Defense" filterKey="defense" current={current("defense")} onSet={setFilter} />
                        <StatInput label="Health" filterKey="health" current={current("health")} onSet={setFilter} />
                    </div>
                </div>

                {/* Footer */}
                <DialogFooter className="flex-row items-center justify-between border-t border-border-default bg-panel px-6 py-4 sm:justify-between">
                    {advancedCount > 0 ? (
                        <button onClick={clearAdvanced} className="text-sm font-bold text-gray-400 transition-colors hover:text-white">
                            Clear advanced filters
                        </button>
                    ) : (
                        <span className="text-xs text-text-muted">No advanced filters active</span>
                    )}
                    <button
                        onClick={onClose}
                        className="rounded-lg border-2 border-primary bg-primary px-5 py-2 text-sm font-semibold text-primary-fg transition-colors hover:bg-tint-pink"
                    >
                        Done
                    </button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ────────────────────────────────────────────────────────────────
// PillGroup — for small lists, with optional dynamic availability
// ────────────────────────────────────────────────────────────────
function PillGroup({
    label, items, filterKey, current, onToggle, multiSelect = false,
    availabilityUrl, crossFilters, collectionOverride,
}: {
    label: string;
    items: { value: string; label: string }[];
    filterKey: FilterKey;
    current: string;
    onToggle: (key: FilterKey, value: string) => void;
    multiSelect?: boolean;
    availabilityUrl?: string;
    crossFilters?: Record<string, string | undefined>;
    /** When set, grays out any item whose value is not in this Set (collection mode). */
    collectionOverride?: Set<string>;
}) {
    const selectedValues = multiSelect ? new Set(current.split(",").filter(Boolean)) : null;
    const [availableValues, setAvailableValues] = useState<Set<string> | null>(null);

    // Stable serialisation of crossFilters for useEffect dependency
    const crossFilterKey = crossFilters
        ? Object.entries(crossFilters)
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}=${v}`)
            .join("&")
        : "";

    useEffect(() => {
        // Skip API fetching when collectionOverride is provided
        if (collectionOverride !== undefined) { setAvailableValues(null); return; }
        if (!availabilityUrl) { setAvailableValues(null); return; }
        if (!crossFilterKey) { setAvailableValues(null); return; }

        const controller = new AbortController();
        fetch(`${availabilityUrl}?${crossFilterKey}`, { signal: controller.signal })
            .then((r) => r.json())
            .then((data: string[]) => setAvailableValues(new Set(data)))
            .catch(() => { });
        return () => controller.abort();
    }, [availabilityUrl, crossFilterKey, collectionOverride]);

    return (
        <div>
            <span className="mb-2 block font-mono text-[11px] text-text-muted">
                {label}
            </span>
            <div className="flex flex-wrap gap-1.5">
                {items.map((item) => {
                    const isSelected = multiSelect
                        ? (selectedValues?.has(item.value) ?? false)
                        : current === item.value;

                    // Availability: collectionOverride takes priority over API-fetched availableValues
                    const isUnavailable = isSelected
                        ? false
                        : collectionOverride !== undefined
                            ? !collectionOverride.has(item.value)
                            : availableValues !== null && !availableValues.has(item.value);

                    return (
                        <button
                            key={item.value}
                            onClick={() => !isUnavailable && onToggle(filterKey, item.value)}
                            className={cx(
                                "px-2.5 py-1 rounded-md text-xs font-bold border-2 transition-all duration-150",
                                isSelected
                                    ? "bg-accent-teal/15 border-accent-teal/50 text-tint-teal"
                                    : isUnavailable
                                        ? "bg-inset border-white/5 text-text-muted cursor-not-allowed"
                                        : "bg-control border-white/10 text-gray-400 hover:border-white/30 hover:text-white"
                            )}
                        >
                            {item.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

// ────────────────────────────────────────────────────────────────
// SearchablePillGroup — pills with a search filter for large lists
// ────────────────────────────────────────────────────────────────
function SearchablePillGroup({
    label, items, filterKey, current, onToggle, multiSelect, availabilityUrl,
    crossFilters, collectionOverride,
}: {
    label: string;
    items: { value: string; label: string }[];
    filterKey: FilterKey;
    current: string;
    onToggle: (key: FilterKey, value: string) => void;
    multiSelect?: boolean;
    availabilityUrl?: string;
    crossFilters?: Record<string, string | undefined>;
    collectionOverride?: Set<string>;
}) {
    const [search, setSearch] = useState("");
    const [availableValues, setAvailableValues] = useState<Set<string> | null>(null);

    const selectedSet = useMemo(() => {
        if (!current) return new Set<string>();
        return new Set(multiSelect ? current.split(",").filter(Boolean) : [current]);
    }, [current, multiSelect]);

    // Stable serialisation of crossFilters for useEffect dependency
    const crossFilterKey = crossFilters
        ? Object.entries(crossFilters)
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}=${v}`)
            .join("&")
        : "";

    // Fetch available values when selection or cross-filter changes
    useEffect(() => {
        if (collectionOverride !== undefined) { setAvailableValues(null); return; }
        if (!multiSelect || !availabilityUrl) { setAvailableValues(null); return; }
        const selectedArr = Array.from(selectedSet);
        if (selectedArr.length === 0 && !crossFilterKey) { setAvailableValues(null); return; }

        const params = new URLSearchParams();
        if (selectedArr.length > 0) params.set("selected", selectedArr.join(","));
        if (crossFilters) {
            for (const [k, v] of Object.entries(crossFilters)) {
                if (v) params.set(k, v);
            }
        }

        const controller = new AbortController();
        fetch(`${availabilityUrl}?${params.toString()}`, {
            signal: controller.signal,
        })
            .then((r) => r.json())
            .then((data: string[]) => setAvailableValues(new Set(data)))
            .catch(() => { });
        return () => controller.abort();
    }, [selectedSet, multiSelect, availabilityUrl, crossFilterKey, crossFilters, collectionOverride]);

    const filtered = useMemo(() => {
        let list = items;
        if (!search) {
            // When we have availability data, show selected first, then available, then unavailable
            const effectiveAvailable = collectionOverride ?? availableValues;
            if (effectiveAvailable) {
                list = [
                    ...items.filter((i) => selectedSet.has(i.value)),
                    ...items.filter((i) => !selectedSet.has(i.value) && effectiveAvailable.has(i.value)),
                    ...items.filter((i) => !selectedSet.has(i.value) && !effectiveAvailable.has(i.value)),
                ];
            }
            return list;
        }
        const q = search.toLowerCase();
        return items.filter((i) => i.label.toLowerCase().includes(q));
    }, [items, search, availableValues, selectedSet, collectionOverride]);

    return (
        <div>
            <span className="mb-2 block font-mono text-[11px] text-text-muted">
                {label}
                {selectedSet.size > 0 && (
                    <span className="ml-2 text-[10px] font-bold text-tint-teal">
                        {selectedSet.size} selected
                    </span>
                )}
            </span>
            <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${label.toLowerCase()}s…`}
                className="mb-2 w-full rounded-md border border-border-default bg-inset px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:border-accent-pink focus:outline-none"
            />
            <div className="max-h-48 overflow-y-auto rounded-lg border border-border-default p-2">
                <div className="flex flex-wrap gap-1.5">
                    {filtered.map((item) => {
                        const isSelected = selectedSet.has(item.value);
                        const effectiveAvailable = collectionOverride ?? availableValues;
                        const isAvailable = !effectiveAvailable || effectiveAvailable.has(item.value) || isSelected;
                        return (
                            <button
                                key={item.value}
                                onClick={() => isAvailable ? onToggle(filterKey, item.value) : undefined}
                                disabled={!isAvailable}
                                className={cx(
                                    "px-2.5 py-1 rounded-md text-xs font-bold border-2 transition-all duration-150",
                                    isSelected
                                        ? "bg-accent-teal/15 border-accent-teal/50 text-tint-teal"
                                        : isAvailable
                                            ? "bg-control border-white/10 text-gray-400 hover:border-white/30 hover:text-white"
                                            : "bg-inset border-white/5 text-gray-700 cursor-not-allowed opacity-40"
                                )}
                            >
                                {item.label}
                            </button>
                        );
                    })}
                    {filtered.length === 0 && (
                        <span className="text-sm text-text-muted px-2 py-1">No matches</span>
                    )}
                </div>
            </div>
        </div>
    );
}

// ────────────────────────────────────────────────────────────────
// SearchableSelect — for large lists
// ────────────────────────────────────────────────────────────────
function SearchableSelect({
    label, items, filterKey, current, currentLabel, onSelect, availabilityUrl, crossFilters, placeholder,
    collectionOverride,
}: {
    label: string;
    items: { value: string; label: string }[];
    filterKey: FilterKey;
    current: string;
    currentLabel?: string;
    onSelect: (key: FilterKey, value: string | null) => void;
    availabilityUrl?: string;
    crossFilters?: Record<string, string | undefined>;
    placeholder?: string;
    collectionOverride?: Set<string>;
}) {
    const [open, setOpen] = useState(false);
    const [availableValues, setAvailableValues] = useState<Set<string> | null>(null);

    // Stable serialisation of crossFilters for useEffect dependency
    const crossFilterKey = crossFilters
        ? Object.entries(crossFilters)
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}=${v}`)
            .join("&")
        : "";

    useEffect(() => {
        if (collectionOverride !== undefined) { setAvailableValues(null); return; }
        if (!availabilityUrl) { setAvailableValues(null); return; }
        if (!crossFilterKey) { setAvailableValues(null); return; }
        const controller = new AbortController();
        fetch(`${availabilityUrl}?${crossFilterKey}`, { signal: controller.signal })
            .then((r) => r.json())
            .then((data: string[]) => setAvailableValues(new Set(data)))
            .catch(() => { });
        return () => controller.abort();
    }, [availabilityUrl, crossFilterKey, collectionOverride]);

    const displayLabel = current
        ? currentLabel || items.find((i) => i.value === current)?.label || current
        : "";

    // Effective availability: collectionOverride wins over API-fetched
    const effectiveAvailable = collectionOverride ?? availableValues;

    function choose(value: string | null) {
        onSelect(filterKey, value);
        setOpen(false);
    }

    return (
        <div className="relative">
            <span className="mb-2 block font-mono text-[11px] text-text-muted">
                {label}
            </span>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <button
                        className={cx(
                            "w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm border-2 transition-all duration-150 text-left",
                            current
                                ? "bg-accent-teal/15 border-accent-teal/50 text-tint-teal"
                                : "bg-inset border-white/10 text-gray-400 hover:border-white/30"
                        )}
                    >
                        <span className="truncate">{displayLabel || placeholder || `All ${label}s`}</span>
                        <span className="flex items-center gap-1 ml-2 shrink-0">
                            {current && (
                                <span
                                    role="button"
                                    tabIndex={-1}
                                    aria-label="Clear"
                                    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); choose(null); }}
                                    className="text-gray-500 hover:text-white text-xs transition-colors cursor-pointer"
                                >
                                    ×
                                </span>
                            )}
                            <ChevronDown className={cx("w-4 h-4 transition-transform text-gray-500", open && "rotate-180")} />
                        </span>
                    </button>
                </PopoverTrigger>
                <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="w-(--radix-popover-trigger-width) overflow-hidden rounded-lg border border-border-default bg-panel p-0 shadow-2xl"
                >
                    <Command>
                        <CommandInput placeholder={`Search ${label.toLowerCase()}s…`} className="text-white" />
                        <CommandList className="max-h-48">
                            <CommandEmpty className="px-3 py-3 text-center text-sm text-text-muted">
                                No matches
                            </CommandEmpty>
                            <CommandGroup className="p-1">
                                <CommandItem
                                    value={placeholder || `All ${label}s`}
                                    onSelect={() => choose(null)}
                                    className={cx(
                                        "cursor-pointer rounded-md px-3 py-1.5 text-sm",
                                        !current ? "bg-accent-teal/10 text-tint-teal" : "text-gray-300",
                                    )}
                                >
                                    {placeholder || `All ${label}s`}
                                </CommandItem>
                                {items.map((item) => {
                                    const isUnavailable = effectiveAvailable != null
                                        && current !== item.value
                                        && !effectiveAvailable.has(item.value);
                                    return (
                                        <CommandItem
                                            key={item.value}
                                            value={`${item.label} ${item.value}`}
                                            disabled={isUnavailable}
                                            onSelect={() => choose(item.value)}
                                            className={cx(
                                                "cursor-pointer rounded-md px-3 py-1.5 text-sm",
                                                current === item.value
                                                    ? "bg-accent-teal/10 text-tint-teal"
                                                    : isUnavailable
                                                        ? "text-gray-700"
                                                        : "text-gray-300",
                                            )}
                                        >
                                            {item.label}
                                        </CommandItem>
                                    );
                                })}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
        </div>
    );
}

// ────────────────────────────────────────────────────────────────
// StatInput — a simple numeric input for stat filters
// ────────────────────────────────────────────────────────────────
function StatInput({
    label, filterKey, current, onSet,
}: {
    label: string;
    filterKey: FilterKey;
    current: string;
    onSet: (key: FilterKey, value: string | null) => void;
}) {
    const [value, setValue] = useState(current);

    // Sync with URL changes
    useEffect(() => { setValue(current); }, [current]);

    return (
        <div>
            <label className="mb-1 block font-mono text-[11px] text-text-muted">{label}</label>
            <input
                type="number"
                min="0"
                placeholder="Any"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => onSet(filterKey, value || null)}
                onKeyDown={(e) => { if (e.key === "Enter") onSet(filterKey, value || null); }}
                className="w-full rounded-lg border border-border-default bg-inset px-3 py-1.5 text-sm text-gray-200 placeholder-text-muted transition-colors focus:border-accent-pink focus:outline-none"
            />
        </div>
    );
}

// ── Helpers ──
function formatLabel(key: string): string {
    const map: Record<string, string> = {
        set: "Set", rarity: "Rarity", foiling: "Foiling", edition: "Edition",
        color: "Color", class: "Class", pitch: "Pitch", keyword: "Keyword",
        subtype: "Subtype", talent: "Talent", fusion: "Fusion",
        specialization: "Specialization", inStockOnly: "In Stock",
        power: "Power", health: "Health", cost: "Cost", defense: "Defense",
    };
    return map[key] || key;
}

function pitchLabel(p: string): string {
    // Words, not coloured emoji (Neon Minimal: no emoji). FAB pitch 1/2/3 = red/yellow/blue.
    const colors: Record<string, string> = { "1": "Red (1)", "2": "Yellow (2)", "3": "Blue (3)" };
    return colors[p] || p;
}

function getDisplayValue(key: string, value: string, options: FilterOptions): string {
    if (key === "set") return options.sets.find((s) => s.set_code === value)?.name || value;
    if (key === "edition") return options.editions.find((e) => e.unique_id === value)?.name || value;
    return value;
}
