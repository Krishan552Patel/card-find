"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cx } from "@/lib/design/cx";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shadcn/command";

export interface SearchableSelectOption {
  value: string;
  label: string;
  count?: number;
}

interface SearchableSelectProps {
  label: string;
  value: string;
  onChange: (value: string | null) => void;
  options: SearchableSelectOption[];
  allLabel: string;
  searchPlaceholder?: string;
  className?: string;
}

const ROW_BASE =
  "flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition data-[selected=true]:bg-white/5 data-[selected=true]:text-white";

/**
 * Searchable single-select combobox. Built on shadcn Popover + Command (cmdk):
 * keyboard navigation, type-to-filter, and focus management come from the
 * primitives; the site look is kept via the classes below.
 */
export default function SearchableSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
  searchPlaceholder = "Search...",
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);

  const selected = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  );

  function select(nextValue: string | null) {
    onChange(nextValue);
    setOpen(false);
  }

  return (
    <div className={cx("relative", className)}>
      <span className="mb-1 block font-mono text-[11px] text-text-muted">
        {label}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cx(
              "flex h-10 w-full items-center justify-between gap-2 rounded-lg border-2 bg-inset px-3 text-left text-sm text-white outline-none transition",
              open ? "border-accent-teal" : "border-white/10 hover:border-white/30",
            )}
          >
            <span className={cx("min-w-0 truncate", !selected && "text-gray-400")}>
              {selected?.label ?? allLabel}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cx("h-4 w-4 shrink-0 text-gray-500 transition", open && "rotate-180")}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={8}
          className="w-(--radix-popover-trigger-width) min-w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-border-default bg-panel p-0 shadow-2xl shadow-black/40"
        >
          <Command className="bg-transparent">
            <CommandInput placeholder={searchPlaceholder} className="text-white" />
            <CommandList className="max-h-72">
              <CommandEmpty className="px-3 py-6 text-center text-sm font-bold text-gray-500">
                No matches
              </CommandEmpty>
              <CommandGroup className="p-1">
                <CommandItem
                  value={allLabel}
                  onSelect={() => select(null)}
                  className={cx(
                    ROW_BASE,
                    !value ? "bg-accent-teal/15 text-tint-teal" : "text-gray-300",
                  )}
                >
                  <span className="truncate">{allLabel}</span>
                  {!value ? <Check className="h-4 w-4 shrink-0 text-tint-teal" /> : null}
                </CommandItem>

                {options.map((option) => {
                  const isSelected = option.value === value;
                  return (
                    <CommandItem
                      key={option.value}
                      value={`${option.label} ${option.value}`}
                      onSelect={() => select(isSelected ? null : option.value)}
                      className={cx(
                        ROW_BASE,
                        isSelected ? "bg-accent-teal/15 text-tint-teal" : "text-gray-300",
                      )}
                    >
                      <span className="min-w-0 truncate">{option.label}</span>
                      <span className="shrink-0 font-mono text-xs text-gray-500">
                        {option.count?.toLocaleString() ?? option.value}
                      </span>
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
